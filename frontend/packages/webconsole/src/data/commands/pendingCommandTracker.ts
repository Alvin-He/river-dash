import { Enum } from "@river-dash/global-data-source/types";
import {
	DataTypes,
	TopicOpenMode,
} from "@river-dash/global-data-source/literals";
import {
	commandDeclaration,
	ambiguousPressureCommand,
	uniqueVariant,
} from "./commandDeclarations";
import {
	NILE_COMMAND_TOPIC,
	NILE_COMMAND_RESPONSE_TOPIC,
} from "../../config/nileTopics";

/** A request whose terminal response has not been observed. */
export interface PendingCommand {
	readonly id: string;
	readonly label: string;
}

const commandLabels = new Map([
	["Valve_Fuel_Pressure", "Fuel pressure"],
	["Valve_Fuel_Run", "Fuel run"],
	["Valve_Fuel_Vent", "Fuel vent"],
	["Valve_Ox_Fill", "Oxidizer fill"],
	["Valve_Ox_Pressure", "Oxidizer pressure"],
	["Valve_Ox_Run", "Oxidizer run"],
	["Valve_Ox_Vent", "Oxidizer vent"],
]);

/** Handles field. */
function field(value: unknown, key: string): unknown {
	return value !== null && typeof value === "object"
		? (value as Record<string, unknown>)[key]
		: undefined;
}

/** Handles command id. */
function commandId(value: unknown): string | undefined {
	const id = field(value, "str");
	return typeof id === "string" && id.trim() !== "" ? id : undefined;
}

/** Wire Group: [{str: id}, {variant: discriminant, value: payload}]. */
export function parseCommandRequest(
	data: unknown,
	declaration?: unknown,
): PendingCommand | undefined {
	if (!Array.isArray(data) || data.length !== 2) return undefined;
	const id = commandId(data[0]);
	const variant = field(data[1], "variant");
	if (!id || typeof variant !== "number" || !Number.isInteger(variant))
		return undefined;
	const command = commandDeclaration(declaration);
	const declared = command?.get_variant(variant);
	if (!command || !declared) return { id, label: `Command variant ${variant}` };
	if (
		!uniqueVariant(command, declared.name) ||
		ambiguousPressureCommand(command, declared.name)
	) {
		return { id, label: `Ambiguous command variant ${variant}` };
	}
	const name = commandLabels.get(declared.name) ?? declared.name;
	const action = field(field(data[1], "value"), "variant");
	const actionName =
		declared.value instanceof Enum && typeof action === "number"
			? declared.value.get_variant(action)?.name
			: undefined;
	const label =
		actionName === undefined
			? name
			: `${name}: ${actionName === "Closed" ? "Close" : actionName}`;
	return { id, label };
}

/** Wire Group: [{str: id}, {int: status_code}, {str: message}].
 * Only HTTP-style terminal responses (200–599) resolve a request.
 */
export function parseCommandResponse(
	data: unknown,
):
	{ id: string; code: number; accepted: boolean; message: string } | undefined {
	if (!Array.isArray(data) || data.length !== 3) return undefined;
	const id = commandId(data[0]);
	const code = field(data[1], "int");
	const message = field(data[2], "str");
	if (
		!id ||
		typeof code !== "number" ||
		!Number.isInteger(code) ||
		code < 200 ||
		code > 599 ||
		typeof message !== "string"
	)
		return undefined;
	return { id, code, accepted: code >= 200 && code < 300, message };
}

/** Handles terminal response id. */
export function terminalResponseId(data: unknown): string | undefined {
	return parseCommandResponse(data)?.id;
}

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
