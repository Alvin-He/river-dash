import {
	REMOTE_TOPIC_CHANGED,
	type GlobalDataTable,
	type RemoteTopicState,
} from "@river-dash/global-data-source";
import type { Transport } from "@river-dash/global-data-source/network_stream";
import { OperatorEventLog } from "../controller/OperatorEventLog";
import { COMMAND_TOPIC, RESPONSE_TOPIC, parseCommandRequest } from "./pendingCommandTracker";
import { LOG_TOPIC } from "../components/StatusBar/statusSource";
import { messageString } from "../components/StatusBar/statusModel";

function sample(table: GlobalDataTable<Transport>, name: string): RemoteTopicState | undefined {
	return table.get_remote_topic(name);
}

function receiptTime(state: RemoteTopicState): string {
	return state.sample ? new Date(state.sample.receivedAtMs).toISOString() : new Date().toISOString();
}

function field(value: unknown, key: string): unknown {
	return value !== null && typeof value === "object" ? (value as Record<string, unknown>)[key] : undefined;
}

function parseResponse(data: unknown): { id: string; accepted: boolean; code: number; message: string } | undefined {
	if (!Array.isArray(data) || data.length !== 3) return undefined;
	const id = field(data[0], "str");
	const code = field(data[1], "int");
	const message = field(data[2], "str");
	return typeof id === "string" && id !== "" && typeof code === "number" && typeof message === "string"
		? { id, accepted: code >= 200 && code < 300, code, message }
		: undefined;
}

function parseLog(raw: string): { timestampMicros: string; tag: string; message: string; severity: "debug" | "info" | "warning" | "error" | "critical" | "unknown" } | undefined {
	const match = /^\s*(\d+)µs[ \t]+\[([A-Z]+)\][ \t]+<([^>\r\n]+)>[ \t]+([\s\S]*?)\r?\n?$/.exec(raw);
	if (!match) return undefined;
	const severity = ({ DBG: "debug", INF: "info", WRN: "warning", ERR: "error", CRT: "critical" } as const)[match[2] as "DBG"] ?? "unknown";
	return { severity, timestampMicros: match[1], tag: match[3], message: match[4] };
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
			const parsed = parseCommandRequest(request.sample.data);
			if (parsed && !log.hasCommandEvent("REQUEST", parsed.id)) log.record("REQUEST", parsed.label, "info", parsed.id, receiptTime(request));
		}
		const response = sample(table, RESPONSE_TOPIC);
		if (response?.sample && seen.get(RESPONSE_TOPIC) !== response.sample) {
			seen.set(RESPONSE_TOPIC, response.sample);
			const parsed = parseResponse(response.sample.data);
			if (parsed && !log.hasCommandEvent("RESPONSE", parsed.id)) log.record("RESPONSE", `${parsed.code}: ${parsed.message}`, parsed.accepted ? "info" : "error", parsed.id, receiptTime(response));
		}
		const message = sample(table, LOG_TOPIC);
		if (message?.sample && seen.get(LOG_TOPIC) !== message.sample) {
			seen.set(LOG_TOPIC, message.sample);
			const raw = messageString(message.sample.data);
			const parsed = raw ? parseLog(raw) : undefined;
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

