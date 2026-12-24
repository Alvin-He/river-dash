import type { GlobalDataTable } from "@river-dash/global-data-source";
import type { Transport } from "@river-dash/global-data-source/network_stream";
import { EventTopicUpdate } from "@river-dash/global-data-source/topic/topic";
import type { OperatorEventWriter } from "../../contracts/operatorEvents";
import { EVENT_KIND, EVENT_SEVERITY } from "../../config/eventEnums";
import {
	NILE_COMMAND_TOPIC,
	NILE_COMMAND_RESPONSE_TOPIC,
	LOG_TOPIC,
} from "../../protocol/nileTopics";
import {
	parseCommandRequest,
	parseCommandResponse,
} from "../../protocol/commandMessages";
import { messageString, parseNileLog } from "../commands/nileMessages";

const OBSERVED_TOPICS = [
	NILE_COMMAND_TOPIC,
	NILE_COMMAND_RESPONSE_TOPIC,
	LOG_TOPIC,
];

/** Records v2 topic updates using each topic's publisher timestamp. */
export function createCommunicationLog(
	table: GlobalDataTable<Transport>,
	log: OperatorEventWriter,
	status: {
		getSnapshot(): { streamConnected?: boolean; commandConnected?: boolean };
		subscribe(listener: () => void): () => void;
	},
) {
	const seen = new Map<string, string>();
	let previousStream: boolean | undefined;
	let previousCommand: boolean | undefined;

	function refresh() {
		for (const name of OBSERVED_TOPICS) {
			const result = table.get_topic(name);
			if (result.isErr()) continue;
			const topic = result.value;
			const timestamp = topic.get_last_update_time();
			if (!timestamp || seen.get(name) === timestamp.toString()) continue;
			seen.set(name, timestamp.toString());
			const data = topic.get_data_reference();
			const serialized = data.network_serialize_update();
			if (name === NILE_COMMAND_TOPIC) {
				const parsed = parseCommandRequest(serialized, data);
				if (parsed && !log.hasCommandEvent(EVENT_KIND.Request, parsed.id))
					log.record(
						EVENT_KIND.Request,
						parsed.label,
						EVENT_SEVERITY.Info,
						parsed.id,
						timestamp.toString(),
					);
			} else if (name === NILE_COMMAND_RESPONSE_TOPIC) {
				const parsed = parseCommandResponse(serialized);
				if (parsed && !log.hasCommandEvent(EVENT_KIND.Response, parsed.id))
					log.record(
						EVENT_KIND.Response,
						`${parsed.code}: ${parsed.message}`,
						parsed.accepted ? EVENT_SEVERITY.Info : EVENT_SEVERITY.Error,
						parsed.id,
						timestamp.toString(),
					);
			} else {
				const raw = messageString(data);
				const parsed = raw ? parseNileLog(raw) : undefined;
				if (raw)
					log.record(
						EVENT_KIND.Log,
						parsed
							? `${parsed.timestampMicros}µs <${parsed.tag}> ${parsed.message}`
							: raw,
						parsed?.severity ?? EVENT_SEVERITY.Unknown,
						undefined,
						timestamp.toString(),
					);
			}
		}
	}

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

	const topicUnsubscribers = OBSERVED_TOPICS.flatMap((name) => {
		const result = table.get_topic(name);
		if (result.isErr()) return [];
		const topic = result.value;
		const onUpdate = () => refresh();
		topic.addEventListener(EventTopicUpdate.TYPE, onUpdate);
		return [() => topic.removeEventListener(EventTopicUpdate.TYPE, onUpdate)];
	});
	const poll = globalThis.setInterval(refresh, 250);
	const unsubscribeStatus = status.subscribe(refreshConnection);
	refreshConnection();
	refresh();
	return {
		dispose() {
			globalThis.clearInterval(poll);
			topicUnsubscribers.forEach((unsubscribe) => unsubscribe());
			unsubscribeStatus();
		},
	};
}
