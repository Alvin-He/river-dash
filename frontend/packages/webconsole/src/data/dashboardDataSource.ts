import { GDT, REMOTE_TOPIC_CHANGED } from "@river-dash/global-data-source";
import { createGdtDataSource } from "./gdtDataSource";
import type { DashboardDataSource } from "./types";
import { createNileTelemetryReader, nileAmbiguousFields } from "./nileTelemetryTopics";
import { NILE_STAND_REPORTS } from "../controller/nileStandReports";

// Verified maximum receipt intervals (milliseconds), keyed by topic.
// An empty map leaves stream freshness thresholds unspecified.
const streamSilenceLimits = new Map<string, number>();

/** Read-only live telemetry; an empty stream never falls back to simulation. */
export function createLiveDataSource(params: URLSearchParams): DashboardDataSource {
	return createGdtDataSource(
		createNileTelemetryReader({
			getTopics: () => GDT.get_remote_read_topics(),
			subscribe(onChange) {
				GDT.addEventListener(REMOTE_TOPIC_CHANGED, onChange);
				return () => GDT.removeEventListener(REMOTE_TOPIC_CHANGED, onChange);
			},
		}, () => GDT.get_remote_topic(NILE_STAND_REPORTS.streamAlive)),
		params.get("timestampClock") === "unix" ? "unix" : "monotonic",
		streamSilenceLimits,
		nileAmbiguousFields,
	);
}
