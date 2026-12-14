import {
	GDT,
	REMOTE_TOPIC_CHANGED,
	REMOTE_STREAM_DISCONNECTED,
	type RemoteTopicSample,
	type RemoteTopicState,
} from "@river-dash/global-data-source";
import {
	DataTypes,
	TopicOpenMode,
} from "@river-dash/global-data-source/literals";
import {
	messageString,
	parseBackendLog,
	type BackendLog,
} from "../commands/nileMessages";
import {
	STREAM_ADDRESS_TOPIC,
	COMMAND_ADDRESS_TOPIC,
	LOG_TOPIC,
} from "../../protocol/nileTopics";
import {
	STREAM_ALIVE_TOPIC,
	COMMAND_ALIVE_TOPIC,
} from "../../protocol/nileTopics";
import {
	connectionReportSample,
	parseConnectionReport,
} from "../../protocol/connectionReports";

export interface StatusSnapshot {
	readonly streamAddress?: string;
	readonly commandAddress?: string;
	readonly streamConnected?: boolean;
	readonly commandConnected?: boolean;
	readonly latestLog?: BackendLog;
}

interface StatusTopicReader {
	read(name: string): RemoteTopicState | undefined;
	subscribe(refresh: () => void, disconnect: () => void): () => void;
}

/** Creates status source. */
export function createStatusSource(reader: StatusTopicReader) {
	let snapshot: StatusSnapshot = {};
	let logSample: RemoteTopicSample | undefined;
	let streamAddressSample: RemoteTopicSample | undefined;
	let commandAddressSample: RemoteTopicSample | undefined;
	let streamSample: RemoteTopicSample | undefined;
	let commandSample: RemoteTopicSample | undefined;
	const listeners = new Set<() => void>();

	/** Handles publish. */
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

	/** Handles connection sample. */
	function connectionSample(name: string): RemoteTopicSample | undefined {
		return connectionReportSample(reader.read(name));
	}

	/** Handles address sample. */
	function addressSample(name: string): RemoteTopicSample | undefined {
		const topic = reader.read(name);
		return topic?.info.mode === TopicOpenMode.ReadWriteMany &&
			topic.info.type === DataTypes.Message
			? topic.sample
			: undefined;
	}

	/** Refreshes the current data. */
	function refresh() {
		const log = reader.read(LOG_TOPIC);
		const nextLog =
			log?.info.type === DataTypes.Message &&
			log.info.mode === TopicOpenMode.ReadWriteMany
				? log.sample
				: undefined;
		const nextStreamAddress = addressSample(STREAM_ADDRESS_TOPIC);
		const nextCommandAddress = addressSample(COMMAND_ADDRESS_TOPIC);
		const nextStream = connectionSample(STREAM_ALIVE_TOPIC);
		const nextCommand = connectionSample(COMMAND_ALIVE_TOPIC);
		let next = snapshot;

		if (nextLog !== logSample) {
			logSample = nextLog;
			const raw = messageString(logSample?.data);
			const parsed = raw === undefined ? undefined : parseBackendLog(raw);
			if (parsed) next = { ...next, latestLog: parsed };
		}
		if (nextStreamAddress !== streamAddressSample) {
			streamAddressSample = nextStreamAddress;
			next = {
				...next,
				streamAddress: messageString(streamAddressSample?.data) || undefined,
			};
		}
		if (nextCommandAddress !== commandAddressSample) {
			commandAddressSample = nextCommandAddress;
			next = {
				...next,
				commandAddress: messageString(commandAddressSample?.data) || undefined,
			};
		}
		if (nextStream !== streamSample) {
			streamSample = nextStream;
			next = {
				...next,
				streamConnected: parseConnectionReport(streamSample?.data),
			};
		}
		if (nextCommand !== commandSample) {
			commandSample = nextCommand;
			next = {
				...next,
				commandConnected: parseConnectionReport(commandSample?.data),
			};
		}
		publish(next);
	}

	/** Handles disconnect. */
	function disconnect() {
		// Keep sample identities so cached reports cannot restore connectivity.
		// Retain the last received error even after the stream disconnects.
		publish({ latestLog: snapshot.latestLog });
	}

	const dispose = reader.subscribe(refresh, disconnect);
	refresh();
	return {
		/** Returns snapshot. */
		getSnapshot: () => snapshot,
		/** Handles subscribe. */
		subscribe(listener: () => void) {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
		dispose,
	};
}

// The source remains subscribed while the status bar is hidden.
export const statusSource = createStatusSource({
	/** Handles read. */
	read: (name) => GDT.get_remote_topic(name),
	/** Handles subscribe. */
	subscribe(refresh, disconnect) {
		GDT.addEventListener(REMOTE_TOPIC_CHANGED, refresh);
		GDT.addEventListener(REMOTE_STREAM_DISCONNECTED, disconnect);
		return () => {
			GDT.removeEventListener(REMOTE_TOPIC_CHANGED, refresh);
			GDT.removeEventListener(REMOTE_STREAM_DISCONNECTED, disconnect);
		};
	},
});
