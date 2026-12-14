import type {
	RemoteTopicState,
	RemoteTopicSample,
} from "@river-dash/global-data-source";
import {
	DataTypes,
	TopicOpenMode,
} from "@river-dash/global-data-source/literals";

export const STREAM_ADDRESS_TOPIC = "nile_stand_stream_addr";
export const COMMAND_ADDRESS_TOPIC = "nile_stand_command_addr";
export const LOG_TOPIC = "nile_messages";

export const STREAM_ALIVE_TOPIC = "nile_stand_stream_alive";
export const COMMAND_ALIVE_TOPIC = "nile_stand_command_alive";

/** Only a current read-only U32 report can establish reported connectivity. */
export function connectionReportSample(
	topic: RemoteTopicState | undefined,
): RemoteTopicSample | undefined {
	return !topic?.disconnected &&
		topic?.info.mode === TopicOpenMode.Read &&
		topic.info.type === DataTypes.U32
		? topic.sample
		: undefined;
}

/** The backend publishes 0 or 1 as a U32 update, not a heartbeat. */
export function parseConnectionReport(data: unknown): boolean | undefined {
	if (typeof data !== "object" || data === null) return undefined;
	const value = (data as { int?: unknown }).int;
	if (value === 0) return false;
	if (value === 1) return true;
	return undefined;
}
