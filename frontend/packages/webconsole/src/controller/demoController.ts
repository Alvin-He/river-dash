import { MockStand } from "./MockStand";
import { MockTopicStore } from "./MockTopicStore";
import { TopicUIController } from "./UIController";
import { OperatorEventLog } from "./OperatorEventLog";

/**
 * TODO(live-controls): Replace this demo composition with the live GDT-backed
 * controller. Valve requests must use the backend's `nile_stand_command` wire
 * schema and correlate responses; the current writer only publishes mock topics.
 */
const topics = new MockTopicStore();
export const operatorEvents = new OperatorEventLog();
export const uiController = new TopicUIController(
	topics,
	topics,
	operatorEvents,
);
// The in-browser demo responds and emits separate *simulated* reports by default.
// This setting never connects to a real stand or bypasses backend interlocks.
export const standSimulator = new MockStand(topics, { autoProcess: true });
standSimulator.reportMode("SAFE"); // Only a simulator startup state, never a real-stand assumption.
