import type { RemoteTopicState } from "@river-dash/global-data-source";
import { flattenGdtTopic } from "./gdtChannels";
import type {
	ChannelFreshness,
	DashboardDataSource,
	DataChannel,
	DataSnapshot,
	Sample,
	SourceClock,
} from "./types";

/** Small read-only port, independent of the transport and command controller. */
export interface RemoteTopicReader {
	getTopics(): readonly RemoteTopicState[];
	subscribe(onChange: () => void): () => void;
}

interface TopicHistory {
	state: RemoteTopicState;
	channels: readonly DataChannel[];
	lastSourceNs?: bigint;
	lastAcceptedReceiptMs?: number;
	awaitingReconnectSample?: boolean;
}

const MAX_POINTS = 3601;
const HISTORY_MS = 3_600_000;

function appendSample(
	previous: readonly Sample<number>[],
	sample: Sample<number>,
) {
	// Do not regress the latest reading or insert out-of-order publisher times.
	const last = previous.at(-1);
	if (last && sample.timestamp < last.timestamp) return previous;
	const history =
		last?.timestamp === sample.timestamp ? previous.slice(0, -1) : previous;
	const next =
		last?.timestamp === sample.timestamp && last.breakBefore
			? { ...sample, breakBefore: true }
			: sample;
	return [
		...history
			.filter((point) => point.timestamp >= sample.timestamp - HISTORY_MS)
			.slice(-(MAX_POINTS - 1)),
		next,
	];
}

function projectTopic(
	topic: RemoteTopicState,
	history: TopicHistory,
	clock: SourceClock,
	sourceNs: bigint | undefined,
	ambiguousRootFields?: readonly string[],
): DataChannel[] {
	const frame = topic.sample;
	// Split whole and fractional milliseconds before converting to number.
	const timestamp =
		sourceNs === undefined
			? undefined
			: Number(sourceNs / 1_000_000n) +
				Number(sourceNs % 1_000_000n) / 1_000_000;
	const previous = new Map(
		history.channels.map((channel) => [channel.id, channel]),
	);
	return flattenGdtTopic(topic, ambiguousRootFields).map((field): DataChannel => {
		const old = previous.get(field.id);
		const lastSample =
			old?.kind === "number" ? old.samples.at(-1) : old?.sample;
		// Ignore older updates for this channel, but never invent a fresh sample.
		if (
			timestamp !== undefined &&
			lastSample &&
			timestamp < lastSample.timestamp &&
			old
		)
			return old;
		const freshness: ChannelFreshness = {
			availability: topic.disconnected || (frame && (field.value === undefined || timestamp === undefined))
				? "unavailable"
				: frame ? "last-known" : "not-received",
			...(frame ? { lastReceivedAtMs: frame.receivedAtMs } : {}),
			sourceClock: clock,
		};
		const metadata =
			frame && timestamp !== undefined
				? {
						timestamp,
						sourceTimestampNs: frame.sourceTimestampNs,
						receivedAtMs: frame.receivedAtMs,
					}
				: undefined;
		// Units are not a separate field in the wire declaration. Do not guess.
		const base = {
			id: field.id, unit: "", freshness,
			...(field.ambiguousLabel ? { ambiguousLabel: true } : {}),
		};
		if (field.kind === "number") {
			const samples = old?.kind === "number" ? old.samples : [];
			const available = metadata !== undefined && field.value !== undefined;
			return {
				...base,
				kind: "number",
				available,
				samples:
					metadata && field.value !== undefined
						? appendSample(samples, {
								...metadata,
								value: field.value,
								...(old?.kind === "number" &&
								!old.available &&
								samples.length > 0
									? { breakBefore: true }
									: {}),
							})
						: samples,
			};
		}
		return {
			...base,
			kind: "text",
			sample:
				metadata && field.value !== undefined
					? { ...metadata, value: field.value }
					: null,
		};
	});
}

/** Shared read-only provider for topics using one publisher clock domain. */
export function createGdtDataSource(
	reader: RemoteTopicReader,
	clock: SourceClock,
	maxSilenceByTopic: ReadonlyMap<string, number> = new Map(),
	ambiguousFieldsByTopic: ReadonlyMap<string, readonly string[]> = new Map(),
): DashboardDataSource {
	let snapshot: DataSnapshot = { origin: "live", channels: [] };
	const histories = new Map<string, TopicHistory>();
	const listeners = new Set<() => void>();
	let detach: (() => void) | undefined;

	function refresh(): boolean {
		let changed = false;
		const topics = reader.getTopics();
		const names = new Set(topics.map((topic) => topic.info.name));
		for (const name of histories.keys()) {
			if (!names.has(name)) {
				histories.delete(name);
				changed = true;
			}
		}
		for (const topic of topics) {
			const name = topic.info.name;
			let history = histories.get(name);
			// Preserve history across a reconnect only if the schema is unchanged.
			const reconnect = history?.state.disconnected && !topic.disconnected &&
				history.state.info.mode === topic.info.mode &&
				history.state.info.type === topic.info.type &&
				JSON.stringify(history.state.info.declaration.network_serialize_declare()) ===
					JSON.stringify(topic.info.declaration.network_serialize_declare());
			if (!history || (history.state.info !== topic.info && !reconnect)) {
				history = {
					state: topic,
					channels: [],
				};
				histories.set(name, history);
			} else if (!reconnect && history.state.sample === topic.sample &&
				history.state.disconnected === topic.disconnected) continue;
			if (topic.disconnected || reconnect) history.awaitingReconnectSample = true;
			const sourceNs = topic.sample
				? BigInt(topic.sample.sourceTimestampNs)
				: undefined;
			if (sourceNs !== undefined && history.awaitingReconnectSample) {
				// A restarted publisher may use a new monotonic clock. Do not mix timelines.
				if (history.lastSourceNs !== undefined && sourceNs <= history.lastSourceNs) {
					history.channels = [];
					history.lastSourceNs = undefined;
				}
				history.awaitingReconnectSample = false;
			}
			if (
				sourceNs !== undefined &&
				history.lastSourceNs !== undefined &&
				sourceNs < history.lastSourceNs
			) {
				// Remember the frame identity without treating old data as fresh.
				history.state = topic;
				continue;
			}
			if (sourceNs !== undefined) history.lastSourceNs = sourceNs;
			history.lastAcceptedReceiptMs = topic.sample?.receivedAtMs;
			history.channels = projectTopic(topic, history, clock, sourceNs, ambiguousFieldsByTopic.get(name));
			history.state = topic;
			changed = true;
		}
		if (changed)
			snapshot = {
				origin: "live",
				channels: Array.from(histories.values()).flatMap(
					(topic) => topic.channels,
				),
				feeds: Array.from(histories, ([id, history]) => ({
					id,
					lastReceivedAtMs: history.lastAcceptedReceiptMs,
					maxSilenceMs: maxSilenceByTopic.get(id),
				})),
			};
		return changed;
	}

	function update() {
		if (refresh()) for (const listener of listeners) listener();
	}

	return {
		getSnapshot() {
			if (!detach) refresh();
			return snapshot;
		},
		subscribe(onChange) {
			const listener = () => onChange();
			listeners.add(listener);
			if (!detach) {
				detach = reader.subscribe(update);
				update();
			}
			return () => {
				listeners.delete(listener);
				if (listeners.size === 0) {
					detach?.();
					detach = undefined;
				}
			};
		},
	};
}
