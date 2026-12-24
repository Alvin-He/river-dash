import { GDT, type GlobalDataTable } from "@river-dash/global-data-source";
import type { Transport } from "@river-dash/global-data-source/network_stream";
import { EventTopicUpdate } from "@river-dash/global-data-source/topic/topic";
import type { Any } from "@river-dash/global-data-source/types/types";
import {
	messageString,
	parseBackendLog,
	type BackendLog,
} from "../commands/nileMessages";
import {
	STREAM_ADDRESS_TOPIC,
	COMMAND_ADDRESS_TOPIC,
	LOG_TOPIC,
	STREAM_ALIVE_TOPIC,
	COMMAND_ALIVE_TOPIC,
} from "../../protocol/nileTopics";
import { parseConnectionReport } from "../../protocol/connectionReports";

export interface StatusSnapshot {
	readonly streamAddress?: string;
	readonly commandAddress?: string;
	readonly streamConnected?: boolean;
	readonly commandConnected?: boolean;
	readonly latestLog?: BackendLog;
}

interface TopicSnapshot {
	readonly data: Any;
	readonly timestamp: string;
}

interface StatusTopicReader {
	read(name: string): TopicSnapshot | undefined;
	subscribe(refresh: () => void): () => void;
}

const STATUS_TOPICS = [
	LOG_TOPIC,
	STREAM_ADDRESS_TOPIC,
	COMMAND_ADDRESS_TOPIC,
	STREAM_ALIVE_TOPIC,
	COMMAND_ALIVE_TOPIC,
] as const;

/** Builds status from ordinary v2 topic values and publisher timestamps. */
export function createStatusSource(reader: StatusTopicReader) {
	let snapshot: StatusSnapshot = {};
	const seen = new Map<string, string>();
	const listeners = new Set<() => void>();

	function publish(next: StatusSnapshot) {
		if (
			next.streamConnected === snapshot.streamConnected &&
			next.commandConnected === snapshot.commandConnected &&
			next.streamAddress === snapshot.streamAddress &&
			next.commandAddress === snapshot.commandAddress &&
			next.latestLog === snapshot.latestLog
		)
			return;
		snapshot = next;
		for (const listener of listeners) listener();
	}

	function changed(name: string): TopicSnapshot | undefined {
		const value = reader.read(name);
		if (value && seen.get(name) === value.timestamp) return undefined;
		if (value) seen.set(name, value.timestamp);
		return value;
	}

	function refresh() {
		let next = snapshot;
		const log = changed(LOG_TOPIC);
		if (log) {
			const raw = messageString(log.data);
			const parsed = raw === undefined ? undefined : parseBackendLog(raw);
			if (parsed) next = { ...next, latestLog: parsed };
		}
		const streamAddress = changed(STREAM_ADDRESS_TOPIC);
		if (streamAddress)
			next = {
				...next,
				streamAddress: messageString(streamAddress.data) || undefined,
			};
		const commandAddress = changed(COMMAND_ADDRESS_TOPIC);
		if (commandAddress)
			next = {
				...next,
				commandAddress: messageString(commandAddress.data) || undefined,
			};
		const stream = changed(STREAM_ALIVE_TOPIC);
		if (stream)
			next = { ...next, streamConnected: parseConnectionReport(stream.data) };
		const command = changed(COMMAND_ALIVE_TOPIC);
		if (command)
			next = { ...next, commandConnected: parseConnectionReport(command.data) };
		publish(next);
	}

	const disposeUpdates = reader.subscribe(refresh);
	const poll = globalThis.setInterval(refresh, 250);
	refresh();
	return {
		getSnapshot: () => snapshot,
		subscribe(listener: () => void) {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		dispose() {
			globalThis.clearInterval(poll);
			disposeUpdates();
		},
	};
}

function readTopic(
	table: GlobalDataTable<Transport>,
	name: string,
): TopicSnapshot | undefined {
	const result = table.get_topic(name);
	if (result.isErr()) return undefined;
	const topic = result.value;
	const timestamp = topic.get_last_update_time();
	return timestamp
		? { data: topic.get_data_reference(), timestamp: timestamp.toString() }
		: undefined;
}

/** A global status observer backed by v2 update events plus known-topic timestamp polling. */
export const statusSource = createStatusSource({
	read: (name) => readTopic(GDT, name),
	subscribe(refresh) {
		const unsubscribers = STATUS_TOPICS.flatMap((name) => {
			const result = GDT.get_topic(name);
			if (result.isErr()) return [];
			const topic = result.value;
			const onUpdate = () => refresh();
			topic.addEventListener(EventTopicUpdate.TYPE, onUpdate);
			return [() => topic.removeEventListener(EventTopicUpdate.TYPE, onUpdate)];
		});
		return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
	},
});
