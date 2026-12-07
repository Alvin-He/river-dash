import type { RemoteTopicState } from "@river-dash/global-data-source";

export const STREAM_ALIVE_TOPIC = "nile_stand_stream_alive";
export const COMMAND_ALIVE_TOPIC = "nile_stand_command_alive";

/** River Dash backend's configured destinations, separate from stand telemetry. */
export const STREAM_ADDRESS_TOPIC = "nile_stand_stream_addr";
export const COMMAND_ADDRESS_TOPIC = "nile_stand_command_addr";

export function isStandAddressTopic(name: string): boolean {
	return name === STREAM_ADDRESS_TOPIC || name === COMMAND_ADDRESS_TOPIC;
}

export function connectionLabel(connected: boolean | undefined): string {
	if (connected === undefined) return "Unknown";
	return connected ? "Connected" : "Not connected";
}

/** A connection report is a retained U32 value, not a periodic heartbeat. */
export function parseConnectionReport(data: unknown): boolean | undefined {
	if (typeof data !== "object" || data === null || !("int" in data)) return undefined;
	if (data.int === 0) return false;
	if (data.int === 1) return true;
	return undefined;
}

/** Retain the newest report within a declaration, including bootstrap updates. */
export function createRetainedReportReader(
	read: () => RemoteTopicState | undefined,
	type: "U32" | "Message",
) {
	let accepted: RemoteTopicState | undefined;

	return () => {
		const topic = read();
		if (topic?.info.mode !== "R" || topic.info.type !== type ||
			topic.disconnected || !topic.sample) {
			accepted = undefined;
			return undefined;
		}
		const previous = accepted?.sample;
		if (previous && accepted?.info === topic.info &&
			BigInt(topic.sample.sourceTimestampNs) < BigInt(previous.sourceTimestampNs)) {
			return previous;
		}
		accepted = topic;
		return topic.sample;
	};
}

export function createConnectionReader(read: () => RemoteTopicState | undefined) {
	const readReport = createRetainedReportReader(read, "U32");
	return () => parseConnectionReport(readReport()?.data);
}
