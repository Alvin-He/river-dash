import { useState, useSyncExternalStore } from "react";
import { ModuleFrame, MODULE_STATUS } from "../../components/ModuleFrame";
import { EVENT_KIND, EVENT_SEVERITY } from "../../config/eventEnums";
import type {
	OperatorEvent,
	OperatorEventReader,
} from "../../controller/OperatorEventLog";
import styles from "./OperatorEventsModule.module.css";

interface Props {
	log: OperatorEventReader;
	isAffected?: boolean;
}

/** Additional event-kind choice that bypasses kind filtering. */
const EVENT_FILTER = { All: "ALL" } as const;
/** Event-kind options, derived from the shared event-kind enum. */
const FILTERS = [EVENT_FILTER.All, ...Object.values(EVENT_KIND)] as const;
type EventFilter_t = (typeof FILTERS)[number];
/** Additional severity choice that bypasses severity filtering. */
const SEVERITY_FILTER = { All: "all" } as const;
/** Severity options, derived from the shared event-severity enum. */
const SEVERITIES = [
	SEVERITY_FILTER.All,
	...Object.values(EVENT_SEVERITY),
] as const;

/** Stable fallback snapshot for server rendering. */
const EMPTY_EVENTS: readonly OperatorEvent[] = [];

/**
 * Displays the in-memory operator event history.
 *
 * Events are recorded by the shared controller/log; filtering affects only this
 * view. The backend is responsible for persistent logging and replay.
 */
export function OperatorEventsModule({ log, isAffected = false }: Props) {
	// Subscribe to the shared log so new command and stand events trigger renders.
	const entries = useSyncExternalStore(
		(onChange) => log.subscribe(onChange),
		() => log.snapshot(),
		() => EMPTY_EVENTS,
	);
	const [filter, setFilter] = useState<EventFilter_t>(EVENT_FILTER.All);
	const [query, setQuery] = useState("");
	const [severity, setSeverity] = useState<(typeof SEVERITIES)[number]>(
		SEVERITY_FILTER.All,
	);

	// Derive from the current snapshot during render. This keeps already stored
	// messages responsive when any filter changes, without waiting for a new log
	// event or relying on a memoized result.
	const searchText = query.trim().toLowerCase();
	const visibleEvents = entries.filter((event) => {
		const matchesKind = filter === EVENT_FILTER.All || event.kind === filter;
		const matchesSeverity =
			severity === SEVERITY_FILTER.All || event.severity === severity;
		const searchableText =
			`${event.message} ${event.commandId ?? ""}`.toLowerCase();
		return (
			matchesKind && matchesSeverity && searchableText.includes(searchText)
		);
	});

	return (
		<ModuleFrame
			title="Operator event log"
			status={MODULE_STATUS.Idle}
			statusLabel="Session history"
			className={isAffected ? "affected-module" : ""}
		>
			<div className={styles.container}>
				<div className={styles.filters}>
					<select
						aria-label="Filter event type"
						value={filter}
						onChange={(event) => setFilter(event.target.value as EventFilter_t)}
					>
						{FILTERS.map((value) => (
							<option key={value} value={value}>
								{value === EVENT_FILTER.All ? "All events" : value}
							</option>
						))}
					</select>
					<select
						aria-label="Filter event severity"
						value={severity}
						onChange={(event) =>
							setSeverity(
								event.currentTarget.value as (typeof SEVERITIES)[number],
							)
						}
					>
						{SEVERITIES.map((value) => (
							<option key={value} value={value}>
								{value === SEVERITY_FILTER.All
									? "All severities"
									: value[0].toUpperCase() + value.slice(1)}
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

				<ol className={styles.entries} aria-label="Operator event history">
					{visibleEvents.length === 0 && (
						<li className={styles.empty}>
							{entries.length === 0
								? "No events recorded yet"
								: "No matching events"}
						</li>
					)}
					{visibleEvents.map((event) => (
						<li key={event.id} className={styles[event.severity]}>
							<div className={styles.meta}>
								<time dateTime={event.occurredAt}>
									{new Date(event.occurredAt).toLocaleTimeString()}
								</time>
								<strong>{event.kind}</strong>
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
