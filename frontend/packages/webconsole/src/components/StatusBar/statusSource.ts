import {
	GDT,
	REMOTE_TOPIC_CHANGED,
	REMOTE_STREAM_DISCONNECTED,
	type RemoteTopicSample,
	type RemoteTopicState,
} from "@river-dash/global-data-source";
import { messageString, parseBackendLog, parseConnectionReport, type BackendLog } from "./statusModel";

export const LOG_TOPIC = "nile_messages";
export const STREAM_ALIVE_TOPIC = "nile_stand_stream_alive";
export const COMMAND_ALIVE_TOPIC = "nile_stand_command_alive";

export interface StatusSnapshot {
	readonly streamConnected?: boolean;
	readonly commandConnected?: boolean;
	readonly latestLog?: BackendLog;
}

interface StatusTopicReader {
	read(name: string): RemoteTopicState | undefined;
	subscribe(refresh: () => void, disconnect: () => void): () => void;
}

export function createStatusSource(reader: StatusTopicReader) {
	let snapshot: StatusSnapshot = {};
	let logSample: RemoteTopicSample | undefined;
	let streamSample: RemoteTopicSample | undefined;
	let commandSample: RemoteTopicSample | undefined;
	const listeners = new Set<() => void>();

	function publish(next: StatusSnapshot) {
		if (next.streamConnected === snapshot.streamConnected &&
			next.commandConnected === snapshot.commandConnected &&
			next.latestLog === snapshot.latestLog) return;
		snapshot = next;
		for (const listener of listeners) listener();
	}

	function connectionSample(name: string): RemoteTopicSample | undefined {
		const topic = reader.read(name);
		return topic?.info.mode === "R" && topic.info.type === "U32"
			? topic.sample : undefined;
	}

	function refresh() {
		const log = reader.read(LOG_TOPIC);
		const nextLog = log?.info.type === "Message" && log.info.mode === "RWM"
			? log.sample : undefined;
		const nextStream = connectionSample(STREAM_ALIVE_TOPIC);
		const nextCommand = connectionSample(COMMAND_ALIVE_TOPIC);
		let next = snapshot;

		if (nextLog !== logSample) {
			logSample = nextLog;
			const raw = messageString(logSample?.data);
			const parsed = raw === undefined ? undefined : parseBackendLog(raw);
			if (parsed) next = { ...next, latestLog: parsed };
		}
		if (nextStream !== streamSample) {
			streamSample = nextStream;
			next = { ...next, streamConnected: parseConnectionReport(streamSample?.data) };
		}
		if (nextCommand !== commandSample) {
			commandSample = nextCommand;
			next = { ...next, commandConnected: parseConnectionReport(commandSample?.data) };
		}
		publish(next);
	}

	function disconnect() {
		// Keep sample identities so cached reports cannot restore connectivity.
		// Retain the last received error even after the stream disconnects.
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
export const statusSource = createStatusSource({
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
