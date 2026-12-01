import type { DataSnapshot } from "../../data/types";
import type { TelemetryReading } from "./types";

/** Translate source values to display text; never manufacture a missing value. */
export function toTelemetryReadings(
	snapshot: DataSnapshot,
): TelemetryReading[] {
	return snapshot.channels.map((channel) => {
		const sample =
			channel.kind === "number"
				? channel.available
					? channel.samples.at(-1)
					: undefined
				: channel.sample;
		const value = sample?.value;
		const text =
			value == null || (typeof value === "number" && !Number.isFinite(value))
				? "—"
				: typeof value === "number" && snapshot.origin === "demo"
					? value.toFixed(1)
					: String(value);
		return {
			name: channel.id,
			value: channel.unit ? `${text} ${channel.unit}` : text,
			// Freshness policy is not yet defined for the stand. A source timestamp
			// is not, by itself, evidence of a healthy physical sensor.
			age: "—",
			canGraph: channel.kind === "number",
		};
	});
}
