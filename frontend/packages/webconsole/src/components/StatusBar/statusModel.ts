import type { DataSnapshot, TelemetryFeed } from "../../data/types";
import type {
	OperatorEvent,
	EventSeverity,
} from "../../controller/OperatorEventLog";

export type FeedState =
	"waiting" | "unmonitored" | "current" | "stale" | "unknown";
export type FeedStatus = TelemetryFeed & { ageMs?: number; state: FeedState };

/** Receipt silence is not sensor health, source age or connection state. */
export function summarizeTelemetry(snapshot: DataSnapshot, now: number) {
	const feeds: FeedStatus[] = (snapshot.feeds ?? []).map((feed) => {
		const receipt = feed.lastReceivedAtMs;
		const limit = feed.maxSilenceMs;
		const ageMs =
			receipt !== undefined && Number.isFinite(receipt) && now >= receipt
				? now - receipt
				: undefined;
		const monitored =
			snapshot.origin !== "replay" &&
			limit !== undefined &&
			Number.isFinite(limit) &&
			limit > 0;
		const state: FeedState =
			receipt === undefined
				? "waiting"
				: ageMs === undefined
					? "unknown"
					: !monitored
						? "unmonitored"
						: ageMs >= limit!
							? "stale"
							: "current";
		return { ...feed, ageMs, state };
	});
	const stale = feeds.filter((feed) => feed.state === "stale").length;
	const waiting = feeds.filter((feed) => feed.state === "waiting").length;
	const unmonitored = feeds.filter(
		(feed) => feed.state === "unmonitored",
	).length;
	const unknown = feeds.filter((feed) => feed.state === "unknown").length;
	const oldestAgeMs = feeds.reduce<number | undefined>(
		(oldest, feed) =>
			feed.ageMs === undefined ? oldest : Math.max(oldest ?? 0, feed.ageMs),
		undefined,
	);
	return { feeds, stale, waiting, unmonitored, unknown, oldestAgeMs };
}

/** Ignore routine unsolicited state reports, but retain correlated reports and responses. */
export function relevantEvents(events: readonly OperatorEvent[]) {
	return events.filter(
		(event) =>
			event.kind !== "REPORT" || event.commandId || event.severity !== "info",
	);
}

export function statusSeverity(
	stale: number,
	latest?: OperatorEvent,
	consoleError?: string,
): EventSeverity {
	if (consoleError || latest?.severity === "error") return "error";
	if (stale || latest?.severity === "warning") return "warning";
	return "info";
}

export function formatAge(ageMs?: number): string {
	if (ageMs === undefined) return "—";
	return ageMs < 1000 ? "<1s" : `${Math.floor(ageMs / 1000)}s`;
}
