/** The origin of the data, not a statement about connectivity or freshness. */
export type DataOrigin = "demo" | "live" | "replay";

/** Publisher clock convention, not a synchronization or clock-domain identifier. */
export type SourceClock = "unix" | "monotonic";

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
	readonly availability: "not-received" | "last-known" | "unavailable";
	readonly lastReceivedAtMs?: number;
	readonly sourceClock: SourceClock;
}

interface Channel {
	/** Stable, unique channel identifier used by saved settings and drag/drop. */
	readonly id: string;
	readonly unit: string;
	/** Optional for demo/replay providers. Policy and alarms belong to consumers. */
	readonly freshness?: ChannelFreshness;
}

export interface NumericChannel extends Channel {
	readonly kind: "number";
	/** False when the current reading is unavailable, even if history remains. */
	readonly available: boolean;
	/** Finite samples ordered by timestamp, oldest first; bounded by the provider. */
	readonly samples: readonly Sample<number>[];
}

export type DiscreteChannel = Channel &
	(
		| { readonly kind: "text"; readonly sample: Sample<string> | null }
		| { readonly kind: "boolean"; readonly sample: Sample<boolean> | null }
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
	readonly origin: DataOrigin;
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
