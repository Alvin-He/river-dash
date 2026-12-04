import type { RemoteTopicSample, RemoteTopicState } from "@river-dash/global-data-source";
import { NILE_STAND_REPORTS } from "../controller/nileStandReports";
import { createConnectionReader, isStandAddressTopic, STREAM_ALIVE_TOPIC, COMMAND_ALIVE_TOPIC } from "./standConnectionTopics";
import { COMMAND_TOPIC, RESPONSE_TOPIC } from "./pendingCommandTracker";
import { LOG_TOPIC } from "./nileMessages";
import type { RemoteTopicReader } from "./gdtDataSource";

// These names are declared by River Dash's intake modules, not the NILE stream.
// The Valve_* topics are command-side placeholders, not stand measurements.
const operationalTopics = new Set([
	STREAM_ALIVE_TOPIC, COMMAND_ALIVE_TOPIC, COMMAND_TOPIC, RESPONSE_TOPIC, LOG_TOPIC,
	"Valve_Fuel_Pressure", "Valve_Fuel_Run", "Valve_Fuel_Vent",
	"Valve_Ox_Pressure", "Valve_Ox_Run", "Valve_Ox_Vent", "Valve_Ox_Fill",
]);

export function isNileTelemetryTopic(name: string): boolean {
	return !isStandAddressTopic(name) && !operationalTopics.has(name);
}

// Preserve the raw record in telemetry, but do not bind ambiguous fields to equipment.
export const nileAmbiguousFields = new Map<string, readonly string[]>([
	[NILE_STAND_REPORTS.valveStates, NILE_STAND_REPORTS.ambiguousValveLabels ?? []],
]);

/** Use the reported stand stream state to invalidate cached telemetry as a group. */
export function createNileTelemetryReader(
	reader: RemoteTopicReader,
	readConnection: () => RemoteTopicState | undefined,
): RemoteTopicReader {
	const isConnected = createConnectionReader(readConnection);
	const invalidated = new Map<string, RemoteTopicSample>();

	return {
		subscribe: (onChange) => reader.subscribe(onChange),
		getTopics() {
			const connected = isConnected() === true;
			const topics = reader.getTopics().filter(topic => isNileTelemetryTopic(topic.info.name));
			const names = new Set(topics.map(topic => topic.info.name));
			for (const name of invalidated.keys()) {
				if (!names.has(name)) invalidated.delete(name);
			}
			return topics.map(topic => {
				const name = topic.info.name;
				if (topic.disconnected) {
					invalidated.delete(name);
					return topic;
				}
				if (!connected && topic.sample) invalidated.set(name, topic.sample);
				if (!connected || (topic.sample && invalidated.get(name) === topic.sample)) {
					return { ...topic, disconnected: true, sample: undefined };
				}
				if (topic.sample) invalidated.delete(name);
				return topic;
			});
		},
	};
}
