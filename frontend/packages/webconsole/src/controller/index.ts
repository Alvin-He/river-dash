export { TopicUIController, canRequestValve } from "./UIController";
export type { CommandActivity, CommandRecord } from "./UIController";
export type { UIController } from "./UIController";
export { MockTopicStore } from "./MockTopicStore";
export { MockStand } from "./simulators/MockStand";
export { GdtDemoStand } from "./simulators/GdtDemoStand";
export type {
	StandSimulator,
	PendingMockRequest,
	AcceptedMockMode,
	AcceptedMockValve,
} from "./simulators/MockStand";
export { OperatorEventLog } from "./OperatorEventLog";
export type {
	OperatorEvent,
	OperatorEventReader,
	OperatorEventWriter,
} from "../contracts/operatorEvents";
export { useStandMode } from "./useStandMode";
/** Public controller enums and topic contracts used by frontend modules. */
export {
	OPERATING_MODE,
	VALVES,
	TOPICS,
	VALVE_TARGET,
	VALVE_STATE,
	VALVE_REPORT_NAME,
	COMMAND_KIND,
	COMMAND_ACTIVITY_STATUS,
	COMMAND_STATUS,
} from "./topics";
/** Value types derived from the controller's constant enums. */
export type {
	OperatingMode_t,
	ValveTarget_t,
	ValveId_t,
	ValveState_t,
	ValveStates,
	CommandActivityStatus_t,
	CommandStatus_t,
	TopicReader,
	TopicWriter,
} from "./topics";

export { validateFireTiming } from "./fireTiming";
export type { FireTiming } from "./fireTiming";
export { evaluateModeTransition } from "./modeRules";
export type { ModeTransitionAssessment } from "./modeRules";
