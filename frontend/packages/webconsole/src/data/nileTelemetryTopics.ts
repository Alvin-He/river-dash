import { GDT_STAND_TOPICS, GDT_VALVE_REPORTS } from "../controller/gdtStandTopicNames";
import { STREAM_ADDRESS_TOPIC, COMMAND_ADDRESS_TOPIC, STREAM_ALIVE_TOPIC, COMMAND_ALIVE_TOPIC, LOG_TOPIC } from "./standConnectionTopics";

// These are River Dash operational topics, not stand sensor declarations.
const operationalTopics = new Set<string>([
	...Object.values(GDT_STAND_TOPICS), ...Object.values(GDT_VALVE_REPORTS),
	STREAM_ADDRESS_TOPIC, COMMAND_ADDRESS_TOPIC, STREAM_ALIVE_TOPIC, COMMAND_ALIVE_TOPIC, LOG_TOPIC,
]);

export function isStandTelemetryTopic(name: string): boolean {
	return !operationalTopics.has(name);
}
