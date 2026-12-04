import {
	GDT,
	REMOTE_TOPIC_CHANGED,
	REMOTE_STREAM_DISCONNECTED,
	type RemoteTopicSample,
	type RemoteTopicState,
} from "@river-dash/global-data-source";
import { LOG_TOPIC, messageString, parseBackendLog, type BackendLog } from "./nileMessages";
import {
	STREAM_ALIVE_TOPIC,
	COMMAND_ALIVE_TOPIC,
	STREAM_ADDRESS_TOPIC,
	COMMAND_ADDRESS_TOPIC,
	createConnectionReader,
	createRetainedReportReader,
} from "./standConnectionTopics";

export interface StatusSnapshot {
	readonly streamConnected?: boolean;
	readonly commandConnected?: boolean;
	readonly latestLog?: BackendLog;
	readonly streamAddress?: string;
	readonly commandAddress?: string;
}

interface StatusTopicReader {
	read(name: string): RemoteTopicState | undefined;
	subscribe(refresh: () => void, disconnect: () => void): () => void;
}

export function createStatusSource(reader: StatusTopicReader) {
	let snapshot: StatusSnapshot = {};
	let logSample: RemoteTopicSample | undefined;
	const streamConnected = createConnectionReader(() => reader.read(STREAM_ALIVE_TOPIC));
	const commandConnected = createConnectionReader(() => reader.read(COMMAND_ALIVE_TOPIC));
	const streamAddress = createRetainedReportReader(() => reader.read(STREAM_ADDRESS_TOPIC), "Message");
	const commandAddress = createRetainedReportReader(() => reader.read(COMMAND_ADDRESS_TOPIC), "Message");
	const listeners = new Set<() => void>();

	function publish(next: StatusSnapshot) {
		if (next.streamConnected === snapshot.streamConnected &&
			next.commandConnected === snapshot.commandConnected &&
			next.latestLog === snapshot.latestLog &&
			next.streamAddress === snapshot.streamAddress &&
			next.commandAddress === snapshot.commandAddress) return;
		snapshot = next;
		for (const listener of listeners) listener();
	}

	function refresh() {
		const log = reader.read(LOG_TOPIC);
		const nextLog = log?.info.type === "Message" && log.info.mode === "RWM"
			? log.sample : undefined;
		let latestLog = snapshot.latestLog;
		if (nextLog !== logSample) {
			logSample = nextLog;
			const raw = messageString(logSample?.data);
			const parsed = raw === undefined ? undefined : parseBackendLog(raw);
			if (parsed) latestLog = parsed;
		}
		publish({
			latestLog,
			streamConnected: streamConnected(),
			commandConnected: commandConnected(),
			streamAddress: messageString(streamAddress()?.data) || undefined,
			commandAddress: messageString(commandAddress()?.data) || undefined,
		});
	}

	function disconnect() {
		// GDT invalidates the remote catalog before emitting this event.
		// The last received error remains part of session history.
		publish({ latestLog: snapshot.latestLog });
	}

	const dispose = reader.subscribe(refresh, disconnect);
	refresh();
	return {
		getSnapshot: () => snapshot,
		subscribe(listener: () => void) {
			listeners.add(listener);
			return () => { listeners.delete(listener); };
		},
		dispose,
	};
}

// The source remains subscribed while the status bar is hidden.
export function createLiveStatusSource() {
	return createStatusSource({
		read: (name) => GDT.get_remote_topic(name),
		subscribe(refresh, disconnect) {
			GDT.addEventListener(REMOTE_TOPIC_CHANGED, refresh);
			GDT.addEventListener(REMOTE_STREAM_DISCONNECTED, disconnect);
			return () => {
				GDT.removeEventListener(REMOTE_TOPIC_CHANGED, refresh);
				GDT.removeEventListener(REMOTE_STREAM_DISCONNECTED, disconnect);
			};
		},
	});
}
