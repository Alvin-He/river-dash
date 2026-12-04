import { ADT, Enum, Group } from "@river-dash/global-data-source/types";

/** A request whose terminal response has not been observed. */
export interface PendingCommand {
	readonly id: string;
	readonly label: string;
}

export const COMMAND_TOPIC = "nile_stand_command";
export const RESPONSE_TOPIC = "nile_stand_command_response";

// Display names for the existing River Dash declaration. Other variants retain
// their declared names; numeric discriminants do not identify equipment.
const commandLabels = new Map([
	["Valve_Fuel_Pressure", "Fuel pressure"],
	["Valve_Fuel_Run", "Fuel run"],
	["Valve_Fuel_Vent", "Fuel vent"],
	["Valve_Ox_Fill", "Oxidizer fill"],
	["Valve_Ox_Pressure", "Oxidizer pressure"],
	["Valve_Ox_Run", "Oxidizer run"],
	["Valve_Ox_Vent", "Oxidizer vent"],
]);

function field(value: unknown, key: string): unknown {
	return value !== null && typeof value === "object" ? (value as Record<string, unknown>)[key] : undefined;
}

function commandId(value: unknown): string | undefined {
	const id = field(value, "str");
	return typeof id === "string" && id.trim() !== "" ? id : undefined;
}

function commandDeclaration(declaration: unknown): ADT | undefined {
	if (!(declaration instanceof Group)) return undefined;
	const command = declaration.find((field) => field.name === "command")?.value;
	return command instanceof ADT ? command : undefined;
}

/** Older backends declared the two pressure commands under discriminant 2. */
function isLegacyPressureVariant(command: ADT, variant: number, name: string): boolean {
	if (variant !== 2 || !["Valve_Fuel_Pressure", "Valve_Ox_Pressure"].includes(name)) return false;
	const names = command.get_variants().map((entry) => entry.name);
	return !names.includes("Valve_Fuel_Pressure") || !names.includes("Valve_Ox_Pressure");
}

/** Wire Group: [{str: id}, {variant: discriminant, value: payload}]. */
export function parseCommandRequest(data: unknown, declaration?: unknown): PendingCommand | undefined {
	if (!Array.isArray(data) || data.length !== 2) return undefined;
	const id = commandId(data[0]);
	const variant = field(data[1], "variant");
	if (!id || typeof variant !== "number" || !Number.isInteger(variant)) return undefined;

	const command = commandDeclaration(declaration);
	const declared = command?.get_variant(variant);
	if (!command || !declared) return { id, label: `Command variant ${variant}` };
	if (isLegacyPressureVariant(command, variant, declared.name)) {
		return { id, label: `Valve request (ambiguous variant ${variant})` };
	}

	const name = commandLabels.get(declared.name) ?? declared.name;
	const action = field(field(data[1], "value"), "variant");
	const actionName = declared.value instanceof Enum && typeof action === "number"
		? declared.value.get_variant(action)?.name : undefined;
	const label = actionName === undefined ? name
		: `${name}: ${actionName === "Closed" ? "Close" : actionName}`;
	return { id, label };
}

export interface CommandResponse {
	readonly id: string;
	readonly statusCode: number;
	readonly message: string;
}

/** Wire Group: [{str: id}, {int: status_code}, {str: message}]. */
export function parseCommandResponse(data: unknown): CommandResponse | undefined {
	if (!Array.isArray(data) || data.length !== 3) return undefined;
	const id = commandId(data[0]);
	const code = field(data[1], "int");
	const message = field(data[2], "str");
	if (!id || typeof code !== "number" || !Number.isInteger(code) ||
		code < 100 || code > 599 || typeof message !== "string") return undefined;
	return { id, statusCode: code, message };
}

/** Informational responses do not resolve a pending request. */
export function terminalResponseId(data: unknown): string | undefined {
	const response = parseCommandResponse(data);
	return response && response.statusCode >= 200 ? response.id : undefined;
}

interface TopicState {
	readonly info: { readonly type: string; readonly mode: string; readonly declaration?: unknown };
	readonly sample?: { readonly data: unknown };
}

export interface PendingSnapshot {
	readonly available: boolean;
	readonly commands: readonly PendingCommand[];
}

/** Session-scoped request/response observation using an injected topic reader. */
export function createPendingCommandSource(
	readTopic: (name: string) => TopicState | undefined,
	subscribeToTopics: (refresh: () => void) => () => void,
) {
	const pending = new Map<string, PendingCommand>();
	// Replication can echo duplicate requests, including after a response.
	// IDs must be unique within a session. Retain terminal IDs for that session.
	const completed = new Set<string>();
	let requestSample: TopicState["sample"];
	let responseSample: TopicState["sample"];
	let snapshot: PendingSnapshot = { available: false, commands: [] };
	const listeners = new Set<() => void>();

	function refresh() {
		const request = readTopic(COMMAND_TOPIC);
		const response = readTopic(RESPONSE_TOPIC);
		const requestTopic = request?.info.type === "Group" && request.info.mode === "RW"
			? request : undefined;
		const responseTopic = response?.info.type === "Group" && response.info.mode === "R"
			? response : undefined;
		const available = requestTopic !== undefined && responseTopic !== undefined;
		let changed = available !== snapshot.available;
		if (requestTopic?.sample !== requestSample) {
			requestSample = requestTopic?.sample;
			const command = parseCommandRequest(requestSample?.data, requestTopic?.info.declaration);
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
		getSnapshot: () => snapshot,
		subscribe(listener: () => void) {
			listeners.add(listener);
			return () => { listeners.delete(listener); };
		},
		dispose: unsubscribe,
	};
}
