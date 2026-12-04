import type { Reading, TelemetrySource } from "@de-nile/pid-viewer";
import type { DashboardDataSource } from "../../data/types";

/** Resolve diagram bindings using the same channel IDs as telemetry and graphs. */
export function createDiagramDataSource(source: DashboardDataSource): TelemetrySource {
	return {
		subscribe(channelId, listener) {
			let previous: Reading | undefined;
			function refresh() {
				const snapshot = source.getSnapshot();
				const channel = snapshot.channels.find(candidate => candidate.id === channelId);
				let reading: Reading;
				if (channel?.ambiguousLabel) {
					reading = { status: "invalid", message: "Ambiguous report label" };
				} else {
					const sample = channel?.kind === "number"
						? channel.available ? channel.samples.at(-1) : undefined
						: channel?.sample;
					reading = sample == null || channel?.freshness?.availability === "unavailable"
						? { status: "unavailable", message: "No current reading" }
						: { status: "available", value: sample.value, freshness: "unconfirmed" };
				}
				// Ignore updates to unrelated channels.
				if (previous?.status === reading.status) {
					if (reading.status === "available" && previous.status === "available" &&
						previous.value === reading.value) return;
					if ((reading.status === "invalid" || reading.status === "unavailable") &&
						previous.status === reading.status && previous.message === reading.message) return;
				}
				previous = reading;
				listener(reading);
			}
			const unsubscribe = source.subscribe(refresh);
			refresh();
			return unsubscribe;
		},
	};
}
