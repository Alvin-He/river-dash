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
	return flattenGdtTopic(topic).map((field): DataChannel => {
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
			availability: !frame
				? "not-received"
				: field.value === undefined || timestamp === undefined
					? "unavailable"
					: "last-known",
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
		const base = { id: field.id, unit: "", freshness };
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
			// A new declaration invalidates the topic history.
			if (!history || history.state.info !== topic.info) {
				history = {
					state: topic,
					channels: [],
				};
				histories.set(name, history);
			} else if (history.state.sample === topic.sample) continue;
			const sourceNs = topic.sample
				? BigInt(topic.sample.sourceTimestampNs)
				: undefined;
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
			history.channels = projectTopic(topic, history, clock, sourceNs);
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
