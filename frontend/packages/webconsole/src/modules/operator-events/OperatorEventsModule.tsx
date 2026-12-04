import { useMemo, useState, useSyncExternalStore } from "react";
import { ModuleFrame } from "../../components/ModuleFrame";
import type {
	OperatorEvent,
	OperatorEventReader,
	EventSeverity,
} from "../../controller/OperatorEventLog";
import styles from "./OperatorEventsModule.module.css";

interface Props {
	log: OperatorEventReader;
	kind: "simulation" | "live";
	isAffected?: boolean;
}

const FILTERS = ["ALL", "REQUEST", "RESPONSE", "REPORT", "SYSTEM", "LOG"] as const;
type Filter = (typeof FILTERS)[number];
const SEVERITIES: readonly ("all" | EventSeverity)[] = [
	"all", "debug", "info", "warning", "error", "critical", "unknown",
];
const EVENT_LABELS: Record<Filter, string> = {
	ALL: "All events", REQUEST: "Request", RESPONSE: "Response",
	REPORT: "Report", SYSTEM: "Connection / system", LOG: "Stand log",
};

/** Stable fallback snapshot for server rendering. */
const EMPTY_EVENTS: readonly OperatorEvent[] = [];

/**
 * Displays the in-memory operator event history.
 *
 * Events are recorded by the shared controller/log; filtering affects only this
 * view. The backend is responsible for persistent logging and replay.
 */
export function OperatorEventsModule({ log, kind, isAffected = false }: Props) {
	// Subscribe to the shared log so new command and stand events trigger renders.
	const entries = useSyncExternalStore(
		(onChange) => log.subscribe(onChange),
		() => log.snapshot(),
		() => EMPTY_EVENTS,
	);
	const [filter, setFilter] = useState<Filter>("ALL");
	const [query, setQuery] = useState("");
	const [severity, setSeverity] = useState<"all" | EventSeverity>("all");

	const visibleEvents = useMemo(() => {
		const searchText = query.trim().toLowerCase();
		return entries.filter((event) => {
			const matchesKind = filter === "ALL" || event.kind === filter;
			const searchableText =
				`${event.message} ${event.commandId ?? ""}`.toLowerCase();
			const matchesSeverity = severity === "all" || event.severity === severity;
			return matchesKind && matchesSeverity && searchableText.includes(searchText);
		});
	}, [entries, filter, severity, query]);

	return (
		<ModuleFrame
			title="Communication log"
			status="idle"
			statusLabel={kind === "simulation" ? "Simulation" : "Live"}
			className={isAffected ? "affected-module" : ""}
		>
			<div className={styles.container}>
				<div className={styles.filters}>
					<select
						aria-label="Filter event type"
						value={filter}
						onChange={(event) => setFilter(event.target.value as Filter)}
					>
						{FILTERS.map((value) => (
							<option key={value} value={value}>
								{EVENT_LABELS[value]}
							</option>
						))}
					</select>
					<select
						aria-label="Filter event severity"
						value={severity}
						onChange={(event) => setSeverity(event.target.value as "all" | EventSeverity)}
					>
						{SEVERITIES.map((value) => (
							<option key={value} value={value}>
								{value === "all" ? "All severities" : value === "unknown" ? "Unclassified" : value[0].toUpperCase() + value.slice(1)}
							</option>
						))}
					</select>
					<input
						aria-label="Search events"
						placeholder="Search messages / IDs"
						value={query}
						onChange={(event) => setQuery(event.target.value)}
					/>
				</div>

				{/* Keep this summary visible even when a small panel clips its event list. */}
				<div className={styles.summary} aria-live="polite">
					{visibleEvents.length} of {entries.length} events
					<span>Session only</span>
				</div>

				<ol className={styles.entries} aria-label="Communication history">
					{visibleEvents.length === 0 && (
						<li className={styles.empty}>
							{entries.length === 0
								? "No events received yet"
								: "No matching events"}
						</li>
					)}
					{visibleEvents.map((event) => (
						<li key={event.id} className={styles[event.severity]}>
							<div className={styles.meta}>
								<time dateTime={event.occurredAt}>
									{new Date(event.occurredAt).toLocaleTimeString()}
								</time>
								<strong>{EVENT_LABELS[event.kind]}</strong>
								<span>{event.severity === "unknown" ? "Unclassified" : event.severity.toUpperCase()}</span>
								{event.commandId && <span>{event.commandId}</span>}
							</div>
							<span className={styles.message}>{event.message}</span>
						</li>
					))}
				</ol>
			</div>
		</ModuleFrame>
	);
}
