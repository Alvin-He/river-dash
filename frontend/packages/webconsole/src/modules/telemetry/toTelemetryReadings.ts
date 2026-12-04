import type { DataSnapshot } from "../../data/types";
import type { TelemetryReading } from "./types";

/** Age of the last accepted receipt, without freshness thresholds or colors. */
export function formatReceiptAge(receivedAtMs: number | undefined, now: number): string {
	if (receivedAtMs === undefined || !Number.isFinite(receivedAtMs)) return "—";
	const seconds = Math.max(0, Math.floor((now - receivedAtMs) / 1000));
	return `${seconds}s`;
}

/** Translate source values to display text; never manufacture a missing value. */
export function toTelemetryReadings(
	snapshot: DataSnapshot,
	now = Date.now(),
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
		const receivedAtMs = sample?.receivedAtMs ?? (snapshot.origin === "demo" ? sample?.timestamp : undefined);
		return {
			name: channel.id,
			value: channel.ambiguousLabel
				? `${text} (ambiguous label)`
				: channel.unit ? `${text} ${channel.unit}` : text,
			age: formatReceiptAge(receivedAtMs, now),
			...(receivedAtMs !== undefined ? { receivedAtMs } : {}),
			canGraph: channel.kind === "number" && !channel.ambiguousLabel,
		};
	});
}
