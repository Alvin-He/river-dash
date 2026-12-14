import {
	GDT,
	REMOTE_TOPIC_CHANGED,
	type GlobalDataTable,
} from "@river-dash/global-data-source";
import type { Transport } from "@river-dash/global-data-source/network_stream";
import { isStandTelemetryTopic } from "../gdt/nileTelemetryTopics";
import { createGdtDataSource } from "../gdt/gdtDataSource";
import { SOURCE_CLOCK, type DashboardDataSource } from "./types";

// Verified maximum receipt intervals (milliseconds), keyed by topic.
// An empty map leaves stream freshness thresholds unspecified.
const streamSilenceLimits = new Map<string, number>();

/** Dashboard telemetry comes from GDT; an empty catalog stays empty. */
export function createDashboardDataSource(
	table: GlobalDataTable<Transport> = GDT,
): DashboardDataSource {
	return createGdtDataSource(
		{
			/** Returns topics. */
			getTopics: () =>
				table
					.get_remote_read_topics()
					.filter(({ info }) => isStandTelemetryTopic(info.name)),
			/** Handles subscribe. */
			subscribe(onChange) {
				table.addEventListener(REMOTE_TOPIC_CHANGED, onChange);
				return () => table.removeEventListener(REMOTE_TOPIC_CHANGED, onChange);
			},
		},
		SOURCE_CLOCK.Unix,
		streamSilenceLimits,
	);
}

export const dashboardDataSource: DashboardDataSource =
	createDashboardDataSource();
