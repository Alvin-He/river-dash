import { MockStand } from "./MockStand";
import { MockTopicStore } from "./MockTopicStore";
import { TopicUIController } from "./UIController";
import { OperatorEventLog } from "./OperatorEventLog";

/** Create a stand simulation isolated from remote topics. */
export function createDemoController() {
	const topics = new MockTopicStore();
	const eventLog = new OperatorEventLog();
	const controller = new TopicUIController(topics, topics, eventLog);
	const simulator = new MockStand(topics, { autoProcess: true });
	simulator.reportMode("SAFE");
	return { controller, simulator, eventLog };
}
