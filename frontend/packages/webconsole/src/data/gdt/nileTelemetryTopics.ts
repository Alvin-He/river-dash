import {
	GDT_STAND_TOPICS,
	GDT_VALVE_REPORTS,
} from "../../protocol/gdtStandTopics";
import {
	NILE_COMMAND_TOPIC,
	NILE_COMMAND_RESPONSE_TOPIC,
} from "../../config/nileTopics";
import {
	STREAM_ADDRESS_TOPIC,
	COMMAND_ADDRESS_TOPIC,
	LOG_TOPIC,
} from "../connections/standConnectionTopics";
import {
	STREAM_ALIVE_TOPIC,
	COMMAND_ALIVE_TOPIC,
} from "../../protocol/connectionReports";

// These are River Dash operational topics, not stand sensor declarations.
const operationalTopics = new Set<string>([
	...Object.values(GDT_STAND_TOPICS),
	NILE_COMMAND_TOPIC,
	NILE_COMMAND_RESPONSE_TOPIC,
	...Object.values(GDT_VALVE_REPORTS),
	STREAM_ADDRESS_TOPIC,
	COMMAND_ADDRESS_TOPIC,
	STREAM_ALIVE_TOPIC,
	COMMAND_ALIVE_TOPIC,
	LOG_TOPIC,
]);

/** Checks whether stand telemetry topic. */
export function isStandTelemetryTopic(name: string): boolean {
	return !operationalTopics.has(name);
}
