import type {
	DashboardDataSource,
	DataSnapshot,
	NumericChannel,
	Sample,
} from "./types";

const HISTORY_LENGTH = 3601;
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
		readonly origin: "demo";
		readonly channels: readonly NumericChannel[];
	}
	let snapshot: DemoSnapshot | undefined;

	function getSnapshot(): DemoSnapshot {
		if (!snapshot) {
			// Initialize on first use (not on the login page). All channels share
			// one initial timestamp, even if creation takes several milliseconds.
			const initialTime = Date.now();
			snapshot = {
				origin: "demo",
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
					kind: "number",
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

	function publishNextSample() {
		const timestamp = Date.now();
		const current = getSnapshot();
		// All demo channels share a clock. Ignore backwards clock adjustments.
		const previousTimestamp = current.channels[0]?.samples.at(-1)?.timestamp;
		if (previousTimestamp !== undefined && timestamp <= previousTimestamp)
			return;
		const cutoff = timestamp - (HISTORY_LENGTH - 1) * SAMPLE_INTERVAL_MS;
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
					...channel.samples
						.filter((sample) => sample.timestamp >= cutoff)
						.slice(-(HISTORY_LENGTH - 1)),
					{ timestamp, value },
				],
			};
		});
		snapshot = {
			origin: "demo",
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
		subscribe(onChange) {
			// Wrap callbacks so two subscriptions to the same callback are independent.
			getSnapshot();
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
