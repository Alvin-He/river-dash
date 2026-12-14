import type { RemoteTopicState } from "@river-dash/global-data-source";
import { flattenGdtTopic } from "./gdtChannels";
import { DATA_ORIGIN } from "../telemetry/types";
import { CHANNEL_AVAILABILITY, CHANNEL_VALUE_KIND } from "../telemetry/types";
import type {
	ChannelFreshness,
	DashboardDataSource,
	DataChannel,
	DataSnapshot,
	Sample,
	SourceClock_t,
} from "../telemetry/types";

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

const MAX_POINTS = 10_000;

/** Append sample. */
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
	const firstRetained = Math.max(0, history.length - (MAX_POINTS - 1));
	return [...history.slice(firstRetained), next];
}

/** Project topic. */
function projectTopic(
	topic: RemoteTopicState,
	history: TopicHistory,
	clock: SourceClock_t,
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
			old?.kind === CHANNEL_VALUE_KIND.Number
				? old.samples.at(-1)
				: old?.sample;
		// Ignore older updates for this channel, but never invent a fresh sample.
		if (
			timestamp !== undefined &&
			lastSample &&
			timestamp < lastSample.timestamp &&
			old
		)
			return old;
		const freshness: ChannelFreshness = {
			availability:
				topic.disconnected ||
				(frame && (field.value === undefined || timestamp === undefined))
					? CHANNEL_AVAILABILITY.Unavailable
					: frame
						? CHANNEL_AVAILABILITY.LastKnown
						: CHANNEL_AVAILABILITY.NotReceived,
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
		if (field.kind === CHANNEL_VALUE_KIND.Number) {
			const samples =
				old?.kind === CHANNEL_VALUE_KIND.Number ? old.samples : [];
			const available = metadata !== undefined && field.value !== undefined;
			return {
				...base,
				kind: CHANNEL_VALUE_KIND.Number,
				available,
				samples:
					metadata && field.value !== undefined
						? appendSample(samples, {
								...metadata,
								value: field.value,
								...(old?.kind === CHANNEL_VALUE_KIND.Number &&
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
			kind: CHANNEL_VALUE_KIND.Text,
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
	clock: SourceClock_t,
	maxSilenceByTopic: ReadonlyMap<string, number> = new Map(),
	origin: DataSnapshot["origin"] = DATA_ORIGIN.Live,
): DashboardDataSource {
	let snapshot: DataSnapshot = { origin, channels: [] };
	const histories = new Map<string, TopicHistory>();
	const listeners = new Set<() => void>();
	let detach: (() => void) | undefined;

	/** Refreshes the current data. */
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
			// Retain history only across compatible declarations in a new session.
			const reconnect =
				history?.state.disconnected &&
				!topic.disconnected &&
				history.state.info.mode === topic.info.mode &&
				history.state.info.type === topic.info.type &&
				JSON.stringify(
					history.state.info.declaration.network_serialize_declare(),
				) ===
					JSON.stringify(topic.info.declaration.network_serialize_declare());
			if (!history || (history.state.info !== topic.info && !reconnect)) {
				history = {
					state: topic,
					channels: [],
				};
				histories.set(name, history);
			} else if (
				!reconnect &&
				history.state.sample === topic.sample &&
				history.state.disconnected === topic.disconnected
			)
				continue;
			if (topic.disconnected || reconnect)
				history.awaitingReconnectSample = true;
			const sourceNs = topic.sample
				? BigInt(topic.sample.sourceTimestampNs)
				: undefined;
			if (sourceNs !== undefined && history.awaitingReconnectSample) {
				// A restarted publisher may have a different clock origin.
				if (
					history.lastSourceNs !== undefined &&
					sourceNs <= history.lastSourceNs
				) {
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
			history.channels = projectTopic(topic, history, clock, sourceNs);
			history.state = topic;
			changed = true;
		}
		if (changed)
			snapshot = {
				origin,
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

	/** Handles update. */
	function update() {
		if (refresh()) for (const listener of listeners) listener();
	}

	return {
		/** Returns snapshot. */
		getSnapshot() {
			if (!detach) refresh();
			return snapshot;
		},
		/** Handles subscribe. */
		subscribe(onChange) {
			/** Handles listener. */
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
