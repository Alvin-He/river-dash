import type {
	RemoteTopicSample,
	RemoteTopicState,
} from "@river-dash/global-data-source";
import {
	DataTypes,
	TopicOpenMode,
} from "@river-dash/global-data-source/literals";

export const STREAM_ALIVE_TOPIC = "nile_stand_stream_alive";
export const COMMAND_ALIVE_TOPIC = "nile_stand_command_alive";

/** Returns a current read-only U32 sample that can establish connectivity. */
export function connectionReportSample(
	topic: RemoteTopicState | undefined,
): RemoteTopicSample | undefined {
	return !topic?.disconnected &&
		topic?.info.mode === TopicOpenMode.Read &&
		topic.info.type === DataTypes.U32
		? topic.sample
		: undefined;
}

/** Decodes the backend's 0/1 U32 connection report. */
export function parseConnectionReport(data: unknown): boolean | undefined {
	if (typeof data !== "object" || data === null) return undefined;
	const value = (data as { int?: unknown }).int;
	if (value === 0) return false;
	if (value === 1) return true;
	return undefined;
}
