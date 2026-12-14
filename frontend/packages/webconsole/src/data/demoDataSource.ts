import type {
	DashboardDataSource,
	DataSnapshot,
	NumericChannel,
	Sample,
} from "./types";
import { CHANNEL_VALUE_KIND, DATA_ORIGIN } from "./types";

const HISTORY_LENGTH = 10_000;
const SAMPLE_INTERVAL_MS = 1000;
const DEMO_MAX_SILENCE_MS = 5 * SAMPLE_INTERVAL_MS;

const definitions = [
	{ id: "ox_pressure", unit: "psi", baseline: 428, variation: 3.5 },
	{ id: "fuel_pressure", unit: "psi", baseline: 391, variation: 3 },
	{ id: "ox_tank_mass", unit: "kg", baseline: 613, variation: 2.5 },
	{ id: "fuel_tank_mass", unit: "kg", baseline: 284, variation: 2 },
	{ id: "stand_load", unit: "kg", baseline: 302, variation: 1.5 },
	{ id: "thrust_chamber_temp", unit: "°C", baseline: 25, variation: 1.2 },
	{ id: "injector_delta_p", unit: "psi", baseline: 36, variation: 1.5 },
	{ id: "vent_line_pressure", unit: "psi", baseline: 14.7, variation: 0.6 },
] as const;

/** Creates history. */
function createHistory(
	baseline: number,
	variation: number,
	now: number,
): Sample<number>[] {
	return Array.from({ length: HISTORY_LENGTH }, (_, index) => ({
		timestamp: now - (HISTORY_LENGTH - index - 1) * SAMPLE_INTERVAL_MS,
		value: baseline + Math.sin(index / 5) * variation,
	}));
}

/** One independent simulated feed, shared by every display that receives it. */
export function createDemoDataSource(): DashboardDataSource {
	interface DemoSnapshot extends DataSnapshot {
		readonly origin: typeof DATA_ORIGIN.Demo;
		readonly channels: readonly NumericChannel[];
	}
	let snapshot: DemoSnapshot | undefined;

	/** Returns snapshot. */
	function getSnapshot(): DemoSnapshot {
		if (!snapshot) {
			// Initialize on first use (not on the login page). All channels share
			// one initial timestamp, even if creation takes several milliseconds.
			const initialTime = Date.now();
			snapshot = {
				origin: DATA_ORIGIN.Demo,
				feeds: [
					{
						id: "Demo telemetry",
						lastReceivedAtMs: initialTime,
						maxSilenceMs: DEMO_MAX_SILENCE_MS,
					},
				],
				channels: definitions.map((definition): NumericChannel => ({
					id: definition.id,
					unit: definition.unit,
					kind: CHANNEL_VALUE_KIND.Number,
					available: true,
					samples: createHistory(
						definition.baseline,
						definition.variation,
						initialTime,
					),
				})),
			};
		}
		return snapshot;
	}

	const listeners = new Set<() => void>();
	let timer: ReturnType<typeof setInterval> | undefined;

	/** Publish next sample. */
	function publishNextSample() {
		const timestamp = Date.now();
		const current = getSnapshot();
		// All demo channels share a clock. Ignore backwards clock adjustments.
		const previousTimestamp = current.channels[0]?.samples.at(-1)?.timestamp;
		if (previousTimestamp !== undefined && timestamp <= previousTimestamp)
			return;
		const channels = current.channels.map((channel, index) => {
			const definition = definitions[index];
			const previous = channel.samples.at(-1);
			const drift = (Math.random() - 0.5) * definition.variation;
			const value =
				(previous?.value ?? definition.baseline) * 0.8 +
				(definition.baseline + drift) * 0.2;
			return {
				...channel,
				samples: [
					...channel.samples.slice(-(HISTORY_LENGTH - 1)),
					{ timestamp, value },
				],
			};
		});
		snapshot = {
			origin: DATA_ORIGIN.Demo,
			channels,
			feeds: [
				{
					id: "Demo telemetry",
					lastReceivedAtMs: timestamp,
					maxSilenceMs: DEMO_MAX_SILENCE_MS,
				},
			],
		};
		for (const listener of listeners) listener();
	}

	return {
		getSnapshot,
		/** Handles subscribe. */
		subscribe(onChange) {
			// Wrap callbacks so two subscriptions to the same callback are independent.
			getSnapshot();
			/** Handles listener. */
			const listener = () => onChange();
			listeners.add(listener);
			if (timer === undefined)
				timer = setInterval(publishNextSample, SAMPLE_INTERVAL_MS);
			return () => {
				listeners.delete(listener);
				if (listeners.size === 0 && timer !== undefined) {
					clearInterval(timer);
					timer = undefined;
				}
			};
		},
	};
}
