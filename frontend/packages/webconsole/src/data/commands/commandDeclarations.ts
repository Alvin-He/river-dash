import {
	ADT,
	Enum,
	Group,
	Message,
} from "@river-dash/global-data-source/types";

/** The existing command wire group contains an ID followed by an ADT. */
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

/** Duplicate names cannot identify an unambiguous command or action. */
export function uniqueVariant(
	declaration: ADT,
	name: string,
): ReturnType<ADT["get_variant"]>;
export function uniqueVariant(
	declaration: Enum,
	name: string,
): ReturnType<Enum["get_variant"]>;
/** Handles unique variant. */
export function uniqueVariant(declaration: ADT | Enum, name: string) {
	const matches = declaration
		.get_variants()
		.filter((entry) => entry.name === name);
	return matches.length === 1 ? matches[0] : undefined;
}

/** Some legacy backend declarations omitted one of the two pressure commands. */
export function ambiguousPressureCommand(command: ADT, name: string): boolean {
	const pressureNames = ["Valve_Fuel_Pressure", "Valve_Ox_Pressure"];
	return (
		pressureNames.includes(name) &&
		pressureNames.some((label) => !uniqueVariant(command, label))
	);
}
