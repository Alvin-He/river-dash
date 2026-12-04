import type { Unsubscribe } from "./topics";

export type EventKind = "REQUEST" | "RESPONSE" | "REPORT" | "SYSTEM" | "LOG";
export type EventSeverity = "debug" | "info" | "warning" | "error" | "critical" | "unknown";
export interface OperatorEvent {
	readonly id: number;
	readonly occurredAt: string;
	readonly kind: EventKind;
	readonly severity: EventSeverity;
	readonly message: string;
	readonly commandId?: string;
}

export interface OperatorEventReader {
	snapshot(): readonly OperatorEvent[];
	subscribe(listener: () => void): Unsubscribe;
}

/**
 * Session-local operator log. Entries are immutable and capped to avoid
 * unbounded browser memory use. Persistent stand logging is separate.
 */
export class OperatorEventLog implements OperatorEventReader {
	private entries: OperatorEvent[] = [];
	private listeners = new Set<() => void>();
	private nextId = 1;
	private readonly limit = 500;

	/** Stable, read-only snapshot for React's useSyncExternalStore. */
	snapshot(): readonly OperatorEvent[] {
		return this.entries;
	}
	subscribe(listener: () => void): Unsubscribe {
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
		};
	}
	record(
		kind: EventKind,
		message: string,
		severity: EventSeverity = "info",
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
