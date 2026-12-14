import type { Unsubscribe } from "./topics";
import {
	EVENT_KIND,
	EVENT_SEVERITY,
	type EventKind_t,
	type EventSeverity_t,
} from "../config/eventEnums";
export interface OperatorEvent {
	id: number;
	occurredAt: string;
	kind: EventKind_t;
	severity: EventSeverity_t;
	message: string;
	commandId?: string;
}
/**
 * Session-local operator log. Entries are immutable and capped to avoid
 * unbounded browser memory use. This is NOT the required persistent stand log.
 */
export interface OperatorEventReader {
	snapshot(): readonly OperatorEvent[];
	subscribe(listener: () => void): Unsubscribe;
}

export class OperatorEventLog implements OperatorEventReader {
	private entries: OperatorEvent[] = [];
	private listeners = new Set<() => void>();
	private nextId = 1;
	private readonly limit = 500;

	/** Checks whether an event records a command. */
	hasCommandEvent(
		kind: typeof EVENT_KIND.Request | typeof EVENT_KIND.Response,
		commandId: string,
	): boolean {
		return this.entries.some(
			(entry) => entry.kind === kind && entry.commandId === commandId,
		);
	}

	/** Stable, read-only snapshot for React's useSyncExternalStore. */
	snapshot(): readonly OperatorEvent[] {
		return this.entries;
	}
	/** Handles subscribe. */
	subscribe(listener: () => void): Unsubscribe {
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
		};
	}
	/** Handles record. */
	record(
		kind: EventKind_t,
		message: string,
		severity: EventSeverity_t = EVENT_SEVERITY.Info,
		commandId?: string,
		occurredAt = new Date().toISOString(),
	): void {
		const entry: OperatorEvent = {
			id: this.nextId++,
			occurredAt,
			kind,
			severity,
			message,
			commandId,
		};
		this.entries = [entry, ...this.entries].slice(0, this.limit);
		this.listeners.forEach((listener) => listener());
	}
}
