import {
	EVENT_KIND,
	type EventKind_t,
	type EventSeverity_t,
} from "../config/eventEnums";

export interface OperatorEvent {
	readonly id: number;
	readonly occurredAt: string;
	readonly kind: EventKind_t;
	readonly severity: EventSeverity_t;
	readonly message: string;
	readonly commandId?: string;
}

export interface OperatorEventReader {
	snapshot(): readonly OperatorEvent[];
	subscribe(listener: () => void): () => void;
}

export interface OperatorEventWriter extends OperatorEventReader {
	hasCommandEvent(
		kind: typeof EVENT_KIND.Request | typeof EVENT_KIND.Response,
		commandId: string,
	): boolean;
	record(
		kind: EventKind_t,
		message: string,
		severity?: EventSeverity_t,
		commandId?: string,
		occurredAt?: string,
	): void;
}
