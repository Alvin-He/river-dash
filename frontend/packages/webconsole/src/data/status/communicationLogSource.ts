import {
	REMOTE_TOPIC_CHANGED,
	type GlobalDataTable,
	type RemoteTopicState,
} from "@river-dash/global-data-source";
import type { Transport } from "@river-dash/global-data-source/network_stream";
import type { OperatorEventWriter } from "../../contracts/operatorEvents";
import { EVENT_KIND, EVENT_SEVERITY } from "../../config/eventEnums";
import {
	NILE_COMMAND_TOPIC,
	NILE_COMMAND_RESPONSE_TOPIC,
} from "../../config/nileTopics";
import {
	parseCommandRequest,
	parseCommandResponse,
} from "../../protocol/commandMessages";
import { LOG_TOPIC } from "../connections/standConnectionTopics";
import { messageString, parseNileLog } from "../commands/nileMessages";

/** Handles sample. */
function sample(
	table: GlobalDataTable<Transport>,
	name: string,
): RemoteTopicState | undefined {
	return table.get_remote_topic(name);
}

/** Handles receipt time. */
function receiptTime(state: RemoteTopicState): string {
	return state.sample
		? new Date(state.sample.receivedAtMs).toISOString()
		: new Date().toISOString();
}

/** Records live wire traffic and connection transitions for the session log. */
export function createCommunicationLog(
	table: GlobalDataTable<Transport>,
	log: OperatorEventWriter,
	status: {
		getSnapshot(): { streamConnected?: boolean; commandConnected?: boolean };
		subscribe(listener: () => void): () => void;
	},
) {
	const seen = new Map<string, object | undefined>();
	let previousStream: boolean | undefined;
	let previousCommand: boolean | undefined;

	/** Refreshes the current data. */
	function refresh() {
		const request = sample(table, NILE_COMMAND_TOPIC);
		if (request?.sample && seen.get(NILE_COMMAND_TOPIC) !== request.sample) {
			seen.set(NILE_COMMAND_TOPIC, request.sample);
			const parsed = parseCommandRequest(
				request.sample.data,
				request.info.declaration,
			);
			if (parsed && !log.hasCommandEvent(EVENT_KIND.Request, parsed.id))
				log.record(
					EVENT_KIND.Request,
					parsed.label,
					EVENT_SEVERITY.Info,
					parsed.id,
					receiptTime(request),
				);
		}
		const response = sample(table, NILE_COMMAND_RESPONSE_TOPIC);
		if (
			response?.sample &&
			seen.get(NILE_COMMAND_RESPONSE_TOPIC) !== response.sample
		) {
			seen.set(NILE_COMMAND_RESPONSE_TOPIC, response.sample);
			const parsed = parseCommandResponse(response.sample.data);
			if (parsed && !log.hasCommandEvent(EVENT_KIND.Response, parsed.id))
				log.record(
					EVENT_KIND.Response,
					`${parsed.code}: ${parsed.message}`,
					parsed.accepted ? EVENT_SEVERITY.Info : EVENT_SEVERITY.Error,
					parsed.id,
					receiptTime(response),
				);
		}
		const message = sample(table, LOG_TOPIC);
		if (message?.sample && seen.get(LOG_TOPIC) !== message.sample) {
			seen.set(LOG_TOPIC, message.sample);
			const raw = messageString(message.sample.data);
			const parsed = raw ? parseNileLog(raw) : undefined;
			if (raw)
				log.record(
					EVENT_KIND.Log,
					parsed
						? `${parsed.timestampMicros}µs <${parsed.tag}> ${parsed.message}`
						: raw,
					parsed?.severity ?? EVENT_SEVERITY.Unknown,
					undefined,
					receiptTime(message),
				);
		}
	}

	/** Refreshes the current data. */
	function refreshConnection() {
		const next = status.getSnapshot();
		if (
			previousStream !== next.streamConnected &&
			(previousStream !== undefined || next.streamConnected !== undefined)
		)
			log.record(
				EVENT_KIND.System,
				`Telemetry connection: ${next.streamConnected === undefined ? "report unavailable" : next.streamConnected ? "connected" : "not connected"}`,
				next.streamConnected ? EVENT_SEVERITY.Info : EVENT_SEVERITY.Warning,
			);
		if (
			previousCommand !== next.commandConnected &&
			(previousCommand !== undefined || next.commandConnected !== undefined)
		)
			log.record(
				EVENT_KIND.System,
				`Command connection: ${next.commandConnected === undefined ? "report unavailable" : next.commandConnected ? "connected" : "not connected"}`,
				next.commandConnected ? EVENT_SEVERITY.Info : EVENT_SEVERITY.Warning,
			);
		previousStream = next.streamConnected;
		previousCommand = next.commandConnected;
	}

	/** Handles on topics. */
	/** Handles topics. */
	const onTopics = () => refresh();
	/** Handles on status. */
	/** Handles status. */
	const onStatus = () => refreshConnection();
	table.addEventListener(REMOTE_TOPIC_CHANGED, onTopics);
	const unsubscribeStatus = status.subscribe(onStatus);
	refreshConnection();
	refresh();
	return {
		/** Releases resources owned by this object. */
		dispose() {
			table.removeEventListener(REMOTE_TOPIC_CHANGED, onTopics);
			unsubscribeStatus();
		},
	};
}
