import {
	DataTypes,
	TopicOpenMode,
} from "@river-dash/global-data-source/literals";
import {
	NILE_COMMAND_TOPIC,
	NILE_COMMAND_RESPONSE_TOPIC,
} from "../../protocol/nileTopics";
import {
	parseCommandRequest,
	terminalResponseId,
	type PendingCommand,
} from "../../protocol/commandMessages";

export interface PendingCommandTopicState {
	readonly info: {
		readonly type: string;
		readonly mode: string;
		readonly declaration?: unknown;
	};
	readonly sample?: { readonly data: unknown };
	readonly disconnected?: true;
}

export interface PendingSnapshot {
	readonly available: boolean;
	readonly commands: readonly PendingCommand[];
}

/** Session-scoped request/response observation using an injected topic reader. */
export function createPendingCommandSource(
	readTopic: (name: string) => PendingCommandTopicState | undefined,
	subscribeToTopics: (refresh: () => void) => () => void,
) {
	const pending = new Map<string, PendingCommand>();
	// Replication can echo duplicate requests, including after a response.
	// IDs must be unique within a session. Retain terminal IDs for that session.
	const completed = new Set<string>();
	let requestSample: PendingCommandTopicState["sample"];
	let responseSample: PendingCommandTopicState["sample"];
	let snapshot: PendingSnapshot = { available: false, commands: [] };
	const listeners = new Set<() => void>();

	/** Refreshes the current data. */
	function refresh() {
		const request = readTopic(NILE_COMMAND_TOPIC);
		const response = readTopic(NILE_COMMAND_RESPONSE_TOPIC);
		const requestTopic =
			!request?.disconnected &&
			request?.info.type === DataTypes.Group &&
			(request.info.mode === TopicOpenMode.ReadWrite ||
				request.info.mode === TopicOpenMode.ReadWriteMany)
				? request
				: undefined;
		const responseTopic =
			!response?.disconnected &&
			response?.info.type === DataTypes.Group &&
			(response.info.mode === TopicOpenMode.Read ||
				response.info.mode === TopicOpenMode.ReadWriteMany)
				? response
				: undefined;
		const available = requestTopic !== undefined && responseTopic !== undefined;
		let changed = available !== snapshot.available;
		if (requestTopic?.sample !== requestSample) {
			requestSample = requestTopic?.sample;
			const command = parseCommandRequest(
				requestSample?.data,
				requestTopic?.info.declaration,
			);
			if (command && !completed.has(command.id) && !pending.has(command.id)) {
				pending.set(command.id, command);
				changed = true;
			}
		}
		if (responseTopic?.sample !== responseSample) {
			responseSample = responseTopic?.sample;
			const id = terminalResponseId(responseSample?.data);
			if (id !== undefined) {
				completed.add(id);
				if (pending.delete(id)) changed = true;
			}
		}
		if (changed) {
			snapshot = { available, commands: [...pending.values()] };
			for (const listener of listeners) listener();
		}
	}

	// Listen for the entire source lifetime, not just while a view is mounted.
	const unsubscribe = subscribeToTopics(refresh);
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
		dispose: unsubscribe,
	};
}

/** Combine observed backend requests with the selected controller's unacknowledged requests. */
export function mergePendingCommands(
	observed: PendingSnapshot,
	local: readonly PendingCommand[],
): PendingSnapshot {
	const commands = new Map(
		observed.commands.map((command) => [command.id, command]),
	);
	for (const command of local) commands.set(command.id, command);
	return { available: observed.available, commands: [...commands.values()] };
}
