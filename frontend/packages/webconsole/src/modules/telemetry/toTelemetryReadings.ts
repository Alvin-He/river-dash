import {
	CHANNEL_VALUE_KIND,
	DATA_ORIGIN,
	channelDisplayName,
	type DataSnapshot,
} from "../../data/telemetry/types";
import type { TelemetryReading } from "./types";

/** Age of the last accepted receipt, without freshness thresholds or colors. */
export function formatReceiptAge(
	receivedAtMs: number | undefined,
	now: number,
): string {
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
			channel.kind === CHANNEL_VALUE_KIND.Number
				? channel.available
					? channel.samples.at(-1)
					: undefined
				: channel.sample;
		const value = sample?.value;
		const text =
			value == null || (typeof value === "number" && !Number.isFinite(value))
				? "—"
				: typeof value === "number" && snapshot.origin === DATA_ORIGIN.Demo
					? value.toFixed(1)
					: String(value);
		const receivedAtMs =
			sample?.receivedAtMs ??
			(snapshot.origin === DATA_ORIGIN.Demo ? sample?.timestamp : undefined);
		return {
			name: channelDisplayName(channel.id),
			value: channel.unit ? `${text} ${channel.unit}` : text,
			age: formatReceiptAge(receivedAtMs, now),
			...(receivedAtMs !== undefined ? { receivedAtMs } : {}),
			canGraph: channel.kind === CHANNEL_VALUE_KIND.Number,
		};
	});
}
