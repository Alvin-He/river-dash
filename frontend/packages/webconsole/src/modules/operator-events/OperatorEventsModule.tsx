import { useState, useSyncExternalStore } from "react";
import { ModuleFrame, MODULE_STATUS } from "../../components/ModuleFrame";
import {
	EVENT_KIND,
	EVENT_SEVERITY,
	type EventSeverity_t,
} from "../../config/eventEnums";
import type {
	OperatorEvent,
	OperatorEventReader,
} from "../../contracts/operatorEvents";

const severityClasses: Partial<Record<EventSeverity_t, string>> = {
	[EVENT_SEVERITY.Warning]: "border-l-2 border-console-caution",
	[EVENT_SEVERITY.Error]: "border-l-2 border-console-error",
};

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
			<div className="flex h-full w-full min-h-0 min-w-0 flex-col gap-[6px] overflow-y-auto text-left text-console-menu-item">
				<div className="flex min-w-0 flex-none flex-wrap gap-[6px]">
					<select
						className="h-[30px] min-w-0 flex-[0_1_112px] rounded border border-console-border bg-console-raised px-[7px] py-[5px] text-console-text-primary scheme-dark hover:border-console-text-secondary hover:bg-console-panel focus-visible:border-console-accent focus-visible:outline-2 focus-visible:outline-console-accent focus-visible:outline-offset-1"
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
						className="h-[30px] min-w-0 flex-[0_1_112px] rounded border border-console-border bg-console-raised px-[7px] py-[5px] text-console-text-primary scheme-dark hover:border-console-text-secondary hover:bg-console-panel focus-visible:border-console-accent focus-visible:outline-2 focus-visible:outline-console-accent focus-visible:outline-offset-1"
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
						className="h-[30px] min-w-0 flex-[1_1_115px] rounded border border-console-border bg-console-raised px-[7px] py-[5px] text-console-text-primary scheme-dark hover:border-console-text-secondary hover:bg-console-panel focus-visible:border-console-accent focus-visible:outline-2 focus-visible:outline-console-accent focus-visible:outline-offset-1"
						aria-label="Search events"
						placeholder="Search messages / IDs"
						value={query}
						onChange={(event) => setQuery(event.target.value)}
					/>
				</div>

				{/* Keep this summary visible even when a small panel clips its event list. */}
				<div
					className="flex flex-none flex-wrap justify-between gap-x-2 gap-y-[3px] text-left text-console-summary text-console-text-muted"
					aria-live="polite"
				>
					{visibleEvents.length} of {entries.length} events
					<span>Session only</span>
				</div>

				<ol
					className="m-0 min-h-[84px] min-w-0 flex-[1_0_84px] list-none overflow-y-auto rounded border border-console-border p-0 text-left"
					aria-label="Operator event history"
				>
					{visibleEvents.length === 0 && (
						<li className="border-b border-console-border px-2 py-[7px] text-console-text-muted last:border-b-0">
							{entries.length === 0
								? "No events recorded yet"
								: "No matching events"}
						</li>
					)}
					{visibleEvents.map((event) => (
						<li
							key={event.id}
							className={`border-b border-console-border px-2 py-[7px] text-left wrap-anywhere last:border-b-0 ${severityClasses[event.severity] ?? ""}`}
						>
							<div className="mb-1 flex flex-wrap items-center gap-x-[9px] gap-y-1 text-console-micro text-console-text-muted">
								<time dateTime={event.occurredAt}>
									{new Date(event.occurredAt).toLocaleTimeString()}
								</time>
								<strong className="text-console-text-secondary">
									{event.kind}
								</strong>
								{event.commandId && <span>{event.commandId}</span>}
							</div>
							<span className="block text-left leading-[1.35]">
								{event.message}
							</span>
						</li>
					))}
				</ol>
			</div>
		</ModuleFrame>
	);
}
