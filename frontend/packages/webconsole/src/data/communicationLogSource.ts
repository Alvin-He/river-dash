import {
	GDT,
	REMOTE_TOPIC_CHANGED,
	type RemoteTopicState,
	type RemoteTopicSample,
} from "@river-dash/global-data-source";
import { OperatorEventLog, type EventSeverity } from "../controller/OperatorEventLog";
import type { StatusSnapshot } from "./statusSource";
import { LOG_TOPIC, messageString, parseNileLog, type NileLogSeverity } from "./nileMessages";
import {
	COMMAND_TOPIC,
	RESPONSE_TOPIC,
	parseCommandRequest,
	parseCommandResponse,
} from "./pendingCommandTracker";

interface StatusReader {
	getSnapshot(): StatusSnapshot;
	subscribe(listener: () => void): () => void;
}

const logSeverities: Record<NileLogSeverity, EventSeverity> = {
	DEBUG: "debug",
	INFO: "info",
	WARNING: "warning",
	ERROR: "error",
	CRITICAL: "critical",
};

function receiptTime(sample: RemoteTopicSample): string {
	return new Date(sample.receivedAtMs).toISOString();
}

/** Records observed traffic independently of whether the log panel is mounted. */
export function createCommunicationLog(
	readTopic: (name: string) => RemoteTopicState | undefined,
	subscribeToTopics: (refresh: () => void) => () => void,
	status: StatusReader,
) {
	const log = new OperatorEventLog();
	const samples = new Map<string, RemoteTopicSample>();

	function newSample(name: string, type: string, mode: string): RemoteTopicState | undefined {
		const topic = readTopic(name);
		if (!topic?.sample || topic.info.type !== type || topic.info.mode !== mode) {
			samples.delete(name);
			return undefined;
		}
		if (samples.get(name) === topic.sample) return undefined;
		samples.set(name, topic.sample);
		return topic;
	}

	function refresh() {
		const request = newSample(COMMAND_TOPIC, "Group", "RW");
		if (request?.sample) {
			const command = parseCommandRequest(request.sample.data, request.info.declaration);
			if (command) log.record("REQUEST", command.label, "info", command.id, receiptTime(request.sample));
		}

		const response = newSample(RESPONSE_TOPIC, "Group", "R");
		if (response?.sample) {
			const reply = parseCommandResponse(response.sample.data);
			if (reply) {
				const severity = reply.statusCode >= 400 ? "error" : reply.statusCode >= 300 ? "warning" : "info";
				log.record("RESPONSE", `${reply.statusCode}: ${reply.message}`, severity,
					reply.id, receiptTime(response.sample));
			}
		}

		const message = newSample(LOG_TOPIC, "Message", "RWM")?.sample;
		if (message) {
			const raw = messageString(message.data);
			if (raw !== undefined) {
				const parsed = parseNileLog(raw);
				const body = parsed ? `${parsed.timestampMicros}µs <${parsed.tag}> ${parsed.message}` : raw;
				log.record("LOG", body, parsed ? logSeverities[parsed.severity] : "unknown",
					undefined, receiptTime(message));
			}
		}
	}

	let previousStatus: StatusSnapshot = {};
	function connectionEvent(label: string, before?: boolean, after?: boolean) {
		if (before === after) return;
		const message = after === undefined ? "report unavailable" : after ? "connected" : "not connected";
		log.record("SYSTEM", `${label}: ${message}`, after === true ? "info" : "warning");
	}
	function refreshConnection() {
		const next = status.getSnapshot();
		connectionEvent("Telemetry connection", previousStatus.streamConnected, next.streamConnected);
		connectionEvent("Command connection", previousStatus.commandConnected, next.commandConnected);
		previousStatus = next;
	}

	const unsubscribeTopics = subscribeToTopics(refresh);
	const unsubscribeStatus = status.subscribe(refreshConnection);
	refreshConnection();
	refresh();
	return {
		log,
		dispose() {
			unsubscribeTopics();
			unsubscribeStatus();
		},
	};
}

export function createLiveCommunicationLog(status: StatusReader) {
	return createCommunicationLog(
		(name) => GDT.get_remote_topic(name),
		(refresh) => {
			GDT.addEventListener(REMOTE_TOPIC_CHANGED, refresh);
			return () => GDT.removeEventListener(REMOTE_TOPIC_CHANGED, refresh);
		},
		status,
	);
}
