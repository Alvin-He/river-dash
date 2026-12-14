/** Data providers that can contribute samples to a dashboard snapshot. */
export const DATA_ORIGIN = {
	Demo: "demo",
	Live: "live",
	Replay: "replay",
} as const;
export type DataOrigin_t = (typeof DATA_ORIGIN)[keyof typeof DATA_ORIGIN];

/** Publisher clock conventions; these do not imply clock synchronization. */
export const SOURCE_CLOCK = {
	Unix: "unix",
	Monotonic: "monotonic",
} as const;
export type SourceClock_t = (typeof SOURCE_CLOCK)[keyof typeof SOURCE_CLOCK];

/** Freshness states for values exposed by data-source adapters. */
export const CHANNEL_AVAILABILITY = {
	NotReceived: "not-received",
	LastKnown: "last-known",
	Unavailable: "unavailable",
} as const;
export type ChannelAvailability_t =
	(typeof CHANNEL_AVAILABILITY)[keyof typeof CHANNEL_AVAILABILITY];

/** Discriminants for numeric, textual, and boolean telemetry channels. */
export const CHANNEL_VALUE_KIND = {
	Number: "number",
	Text: "text",
	Boolean: "boolean",
} as const;
export type ChannelValueKind_t =
	(typeof CHANNEL_VALUE_KIND)[keyof typeof CHANNEL_VALUE_KIND];
export type NumericTextKind_t = Exclude<
	ChannelValueKind_t,
	typeof CHANNEL_VALUE_KIND.Boolean
>;

export interface Sample<T> {
	/** Graph timeline timestamp in milliseconds; no wall-clock epoch is required. */
	readonly timestamp: number;
	readonly value: T;
	/** Optional original publisher timestamp and local receipt time. */
	readonly sourceTimestampNs?: string;
	readonly receivedAtMs?: number;
	/** Start a new graph segment after an explicitly unavailable reading. */
	readonly breakBefore?: boolean;
}

export interface ChannelFreshness {
	/** Last-known means a value was received, not that a sensor is healthy. */
	readonly availability: ChannelAvailability_t;
	readonly lastReceivedAtMs?: number;
	readonly sourceClock: SourceClock_t;
}

interface Channel {
	/** Stable, unique channel identifier used by saved settings and drag/drop. */
	readonly id: string;
	readonly unit: string;
	/** Optional for demo/replay providers. Policy and alarms belong to consumers. */
	readonly freshness?: ChannelFreshness;
}

export interface NumericChannel extends Channel {
	readonly kind: typeof CHANNEL_VALUE_KIND.Number;
	/** False when the current reading is unavailable, even if history remains. */
	readonly available: boolean;
	/** Finite samples ordered by timestamp, oldest first; bounded by the provider. */
	readonly samples: readonly Sample<number>[];
}

export type DiscreteChannel = Channel &
	(
		| {
				readonly kind: typeof CHANNEL_VALUE_KIND.Text;
				readonly sample: Sample<string> | null;
		  }
		| {
				readonly kind: typeof CHANNEL_VALUE_KIND.Boolean;
				readonly sample: Sample<boolean> | null;
		  }
	);

export type DataChannel = NumericChannel | DiscreteChannel;

/** One publisher declaration (or a single simulated feed), not individual fields. */
export interface TelemetryFeed {
	readonly id: string;
	readonly lastReceivedAtMs?: number;
	/** Explicit approved receipt-silence limit; absent for unverified/event-driven feeds. */
	readonly maxSilenceMs?: number;
}

export interface DataSnapshot {
	readonly origin: DataOrigin_t;
	readonly channels: readonly DataChannel[];
	readonly feeds?: readonly TelemetryFeed[];
}

/** Hide the provider namespace from channel labels while keeping stable IDs intact. */
export function channelDisplayName(id: string): string {
	return id.startsWith("gdt/") ? id.slice("gdt/".length) : id;
}

/**
 * Read-only input for dashboard data modules. No transport or React dependency.
 * Keep the snapshot reference stable until an update, then replace it before
 * notifying subscribers. Do not mutate published snapshots or their contents.
 * Subscribe returns an idempotent cleanup; getSnapshot must work without a subscriber.
 */
export interface DashboardDataSource {
	getSnapshot(): DataSnapshot;
	subscribe(onChange: () => void): () => void;
}
