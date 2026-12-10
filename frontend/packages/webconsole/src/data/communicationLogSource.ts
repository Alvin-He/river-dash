import {
	REMOTE_TOPIC_CHANGED,
	type GlobalDataTable,
	type RemoteTopicState,
} from "@river-dash/global-data-source";
import type { Transport } from "@river-dash/global-data-source/network_stream";
import { OperatorEventLog } from "../controller/OperatorEventLog";
import { COMMAND_TOPIC, RESPONSE_TOPIC, parseCommandRequest, parseCommandResponse } from "./pendingCommandTracker";
import { LOG_TOPIC } from "./standConnectionTopics";
import { messageString, parseNileLog } from "./nileMessages";

function sample(table: GlobalDataTable<Transport>, name: string): RemoteTopicState | undefined {
	return table.get_remote_topic(name);
}

function receiptTime(state: RemoteTopicState): string {
	return state.sample ? new Date(state.sample.receivedAtMs).toISOString() : new Date().toISOString();
}

/** Records live wire traffic and connection transitions for the session log. */
export function createCommunicationLog(
	table: GlobalDataTable<Transport>,
	log: OperatorEventLog,
	status: { getSnapshot(): { streamConnected?: boolean; commandConnected?: boolean }; subscribe(listener: () => void): () => void },
) {
	const seen = new Map<string, object | undefined>();
	let previousStream: boolean | undefined;
	let previousCommand: boolean | undefined;

	function refresh() {
		const request = sample(table, COMMAND_TOPIC);
		if (request?.sample && seen.get(COMMAND_TOPIC) !== request.sample) {
			seen.set(COMMAND_TOPIC, request.sample);
			const parsed = parseCommandRequest(request.sample.data, request.info.declaration);
			if (parsed && !log.hasCommandEvent("REQUEST", parsed.id)) log.record("REQUEST", parsed.label, "info", parsed.id, receiptTime(request));
		}
		const response = sample(table, RESPONSE_TOPIC);
		if (response?.sample && seen.get(RESPONSE_TOPIC) !== response.sample) {
			seen.set(RESPONSE_TOPIC, response.sample);
			const parsed = parseCommandResponse(response.sample.data);
			if (parsed && !log.hasCommandEvent("RESPONSE", parsed.id)) log.record("RESPONSE", `${parsed.code}: ${parsed.message}`, parsed.accepted ? "info" : "error", parsed.id, receiptTime(response));
		}
		const message = sample(table, LOG_TOPIC);
		if (message?.sample && seen.get(LOG_TOPIC) !== message.sample) {
			seen.set(LOG_TOPIC, message.sample);
			const raw = messageString(message.sample.data);
			const parsed = raw ? parseNileLog(raw) : undefined;
			if (raw) log.record("LOG", parsed ? `${parsed.timestampMicros}µs <${parsed.tag}> ${parsed.message}` : raw, parsed?.severity ?? "unknown", undefined, receiptTime(message));
		}
	}

	function refreshConnection() {
		const next = status.getSnapshot();
		if (previousStream !== next.streamConnected && (previousStream !== undefined || next.streamConnected !== undefined)) log.record("SYSTEM", `Telemetry connection: ${next.streamConnected === undefined ? "report unavailable" : next.streamConnected ? "connected" : "not connected"}`, next.streamConnected ? "info" : "warning");
		if (previousCommand !== next.commandConnected && (previousCommand !== undefined || next.commandConnected !== undefined)) log.record("SYSTEM", `Command connection: ${next.commandConnected === undefined ? "report unavailable" : next.commandConnected ? "connected" : "not connected"}`, next.commandConnected ? "info" : "warning");
		previousStream = next.streamConnected;
		previousCommand = next.commandConnected;
	}

	const onTopics = () => refresh();
	const onStatus = () => refreshConnection();
	table.addEventListener(REMOTE_TOPIC_CHANGED, onTopics);
	const unsubscribeStatus = status.subscribe(onStatus);
	refreshConnection();
	refresh();
	return { dispose() { table.removeEventListener(REMOTE_TOPIC_CHANGED, onTopics); unsubscribeStatus(); } };
}

