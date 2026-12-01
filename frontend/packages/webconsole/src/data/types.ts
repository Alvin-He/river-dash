/** The origin of the data, not a statement about connectivity or freshness. */
export type DataOrigin = "demo" | "live" | "replay";

export interface Sample<T> {
	/** Source timestamp, expressed as milliseconds since the Unix epoch. */
	readonly timestamp: number;
	readonly value: T;
}

interface Channel {
	/** Stable, unique channel identifier used by saved settings and drag/drop. */
	readonly id: string;
	readonly unit: string;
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

export interface DataSnapshot {
	readonly origin: DataOrigin;
	readonly channels: readonly DataChannel[];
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
