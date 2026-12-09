import { GDT, REMOTE_TOPIC_CHANGED } from "@river-dash/global-data-source";
import { createGdtDataSource } from "./gdtDataSource";
import type { DashboardDataSource } from "./types";

// Verified maximum receipt intervals (milliseconds), keyed by topic.
// An empty map leaves stream freshness thresholds unspecified.
const streamSilenceLimits = new Map<string, number>();

/** Dashboard telemetry comes from GDT; an empty catalog stays empty. */
export const dashboardDataSource: DashboardDataSource = createGdtDataSource(
	{
		getTopics: () => GDT.get_remote_read_topics(),
		subscribe(onChange) {
			GDT.addEventListener(REMOTE_TOPIC_CHANGED, onChange);
			return () => GDT.removeEventListener(REMOTE_TOPIC_CHANGED, onChange);
		},
	},
	"unix",
	streamSilenceLimits,
);
