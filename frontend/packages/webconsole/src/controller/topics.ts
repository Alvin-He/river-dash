/** Shared operator-control topic contracts. Valve IDs match nile-common. */
export const TOPICS = {
	reportedMode: "stand/mode",
	requestedMode: "stand/mode/request",
	valveStates: "stand/valves",
	valveRequest: "stand/valves/request",
	commandResponse: "stand/commands/response",
	/** Controller request key; the selected provider determines how it is submitted. */
	fireRequest: "stand/fire/request/mock",
} as const;

/** Operating modes reported by the stand and accepted by control requests. */
export const OPERATING_MODE = {
	Safe: "SAFE",
	Checkout: "CHECKOUT",
	OxFill: "OX_FILL",
	PressurizationFire: "PRESSURIZATION_FIRE",
} as const;
export type OperatingMode_t =
	(typeof OPERATING_MODE)[keyof typeof OPERATING_MODE];
/** Checks whether operating mode. */
export function isOperatingMode(value: unknown): value is OperatingMode_t {
	return Object.values(OPERATING_MODE).some((mode) => mode === value);
}

// Canonical valve identifiers from nile-common (see valves.ts).
export { VALVES, isValveId } from "./valves";
export type { ValveId_t } from "./valves";
import type { ValveId_t } from "./valves";
import type { FireTiming } from "./fireTiming";

/** Action targets accepted for manual valve requests. */
export const VALVE_TARGET = {
	Open: "OPEN",
	Closed: "CLOSED",
} as const;
export type ValveTarget_t = (typeof VALVE_TARGET)[keyof typeof VALVE_TARGET];

/** Valve states represented in stand reports, including an unknown report. */
export const VALVE_STATE = {
	...VALVE_TARGET,
	Unknown: "UNKNOWN",
} as const;
export type ValveState_t = (typeof VALVE_STATE)[keyof typeof VALVE_STATE];
export type ValveStates = Record<ValveId_t, ValveState_t>;

/** Enum labels used by GDT valve-report declarations. */
export const VALVE_REPORT_NAME = {
	Open: "Open",
	Closed: "Closed",
	Unknown: "Unknown",
} as const;
export type ValveReportName_t =
	(typeof VALVE_REPORT_NAME)[keyof typeof VALVE_REPORT_NAME];

/** Discriminants for operator command requests. */
export const COMMAND_KIND = {
	Mode: "MODE",
	Valve: "VALVE",
	Fire: "FIRE",
} as const;

/** Lifecycle states for commands still awaiting terminal resolution. */
export const COMMAND_ACTIVITY_STATUS = {
	Sent: "SENT",
	Accepted: "ACCEPTED",
	Uncertain: "UNCERTAIN",
} as const;
export type CommandActivityStatus_t =
	(typeof COMMAND_ACTIVITY_STATUS)[keyof typeof COMMAND_ACTIVITY_STATUS];

/** Complete set of command lifecycle outcomes recorded by the controller. */
export const COMMAND_STATUS = {
	...COMMAND_ACTIVITY_STATUS,
	Applied: "APPLIED",
	Reported: "REPORTED",
	Rejected: "REJECTED",
	SendFailed: "SEND_FAILED",
} as const;
export type CommandStatus_t =
	(typeof COMMAND_STATUS)[keyof typeof COMMAND_STATUS];
export type ValveCommand = {
	id: string;
	valve: ValveId_t;
	target: ValveTarget_t;
};
export type ModeCommand = { id: string; mode: OperatingMode_t };
export type FireCommand = { id: string } & FireTiming;
/**
 * Browser-only acknowledgment shape. This is NOT nile-common's wire-level
 * CommandResponse, which uses CommandResponseKind and command-type IDs.
 */
export type MockCommandResponse = {
	id: string;
	accepted: boolean;
	message: string;
};
export type TopicValues = {
	[TOPICS.reportedMode]: OperatingMode_t;
	[TOPICS.requestedMode]: ModeCommand;
	[TOPICS.valveStates]: ValveStates;
	[TOPICS.valveRequest]: ValveCommand;
	[TOPICS.fireRequest]: FireCommand;
	[TOPICS.commandResponse]: MockCommandResponse;
};
export type TopicName_t = keyof TopicValues;
export type Unsubscribe = () => void;
/** The subscriber gets the latest snapshot immediately, even when undefined. */
export interface TopicReader {
	read<T extends TopicName_t>(topic: T): TopicValues[T] | undefined;
	subscribe<T extends TopicName_t>(
		topic: T,
		callback: (value: TopicValues[T] | undefined) => void,
	): Unsubscribe;
}
export interface TopicWriter {
	publish<T extends TopicName_t>(
		topic: T,
		value: TopicValues[T],
	): void | Promise<void>;
}
