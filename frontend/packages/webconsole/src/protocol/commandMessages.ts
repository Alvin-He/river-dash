import {
	Enum,
	Group,
	ADT,
	Message,
} from "@river-dash/global-data-source/types";

/** A command request decoded from the NILE wire representation. */
export interface PendingCommand {
	readonly id: string;
	readonly label: string;
}

/** Extracts the command ADT from the declared request group. */
export function commandDeclaration(declaration: unknown): ADT | undefined {
	if (!(declaration instanceof Group) || declaration.length !== 2)
		return undefined;
	const [id, command] = declaration;
	return id.name === "id" &&
		id.value instanceof Message &&
		command.name === "command" &&
		command.value instanceof ADT
		? command.value
		: undefined;
}

/** Returns a named variant only when its name is unambiguous. */
export function uniqueVariant(
	declaration: ADT,
	name: string,
): ReturnType<ADT["get_variant"]>;
export function uniqueVariant(
	declaration: Enum,
	name: string,
): ReturnType<Enum["get_variant"]>;
export function uniqueVariant(declaration: ADT | Enum, name: string) {
	const matches = declaration
		.get_variants()
		.filter((entry) => entry.name === name);
	return matches.length === 1 ? matches[0] : undefined;
}

/** Detects incomplete legacy declarations for the paired pressure commands. */
export function ambiguousPressureCommand(command: ADT, name: string): boolean {
	const pressureNames = ["Valve_Fuel_Pressure", "Valve_Ox_Pressure"];
	return (
		pressureNames.includes(name) &&
		pressureNames.some((label) => !uniqueVariant(command, label))
	);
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

/** Reads a named field from a decoded GDT wire object. */
function field(value: unknown, key: string): unknown {
	return value !== null && typeof value === "object"
		? (value as Record<string, unknown>)[key]
		: undefined;
}

/** Reads a non-empty command ID from a decoded GDT wire object. */
function commandId(value: unknown): string | undefined {
	const id = field(value, "str");
	return typeof id === "string" && id.trim() !== "" ? id : undefined;
}

/** Decodes a command request and gives it a safe display label. */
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
	)
		return { id, label: `Ambiguous command variant ${variant}` };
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

/** Decodes a terminal NILE command response (HTTP-style status 200–599). */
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

/** Returns the ID of a valid terminal command response. */
export function terminalResponseId(data: unknown): string | undefined {
	return parseCommandResponse(data)?.id;
}
