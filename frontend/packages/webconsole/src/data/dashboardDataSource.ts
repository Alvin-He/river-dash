import { GDT, REMOTE_TOPIC_CHANGED } from "@river-dash/global-data-source";
import { createDemoDataSource } from "./demoDataSource";
import { createGdtDataSource } from "./gdtDataSource";
import type { DashboardDataSource } from "./types";

// Only add verified periodic declarations here, with an approved maximum
// receipt-silence interval in milliseconds. Never infer limits from field names.
const streamSilenceLimits = new Map<string, number>();

// Explicit opt-in; the existing GDT transport retains its own localhost-only
// experimentalStream restriction. Selecting GDT never falls back to demo.
const params = new URLSearchParams(
	typeof window === "undefined" ? "" : window.location.search,
);
export const dashboardDataSource: DashboardDataSource =
	params.get("telemetrySource") === "gdt"
		? createGdtDataSource(
				{
					getTopics: () => GDT.get_remote_read_topics(),
					subscribe(onChange) {
						GDT.addEventListener(REMOTE_TOPIC_CHANGED, onChange);
						return () =>
							GDT.removeEventListener(REMOTE_TOPIC_CHANGED, onChange);
					},
				},
				params.get("timestampClock") === "unix" ? "unix" : "monotonic",
				streamSilenceLimits,
			)
		: createDemoDataSource();
