import type { ValveId_t } from "../contracts/valveIds";

/** GDT topics used for controller-side stand state. */
export const GDT_STAND_TOPICS = {
	operatorMode: "nile_operator_mode",
} as const;

/** Backend report topic associated with each stable valve identifier. */
export const GDT_VALVE_REPORTS = {
	OP: "Valve_Ox_Pressure",
	OV: "Valve_Ox_Vent",
	OR: "Valve_Ox_Run",
	OF: "Valve_Ox_Fill",
	FP: "Valve_Fuel_Pressure",
	FV: "Valve_Fuel_Vent",
	FR: "Valve_Fuel_Run",
} as const satisfies Readonly<Record<ValveId_t, string>>;

/** Numeric GDT ADT variants reserved for mode, fire, and ping commands. */
export const GDT_COMMAND_VARIANT = {
	Safe: 0,
	Fire: 1,
	Ping: 9,
} as const;

/** Numeric GDT ADT variant assigned to each valve command. */
export const GDT_VALVE_COMMAND_VARIANT = {
	FP: 2,
	FR: 3,
	FV: 4,
	OF: 5,
	OP: 6,
	OR: 7,
	OV: 8,
} as const satisfies Readonly<Record<ValveId_t, number>>;

export type GdtValveCommandVariant_t =
	(typeof GDT_VALVE_COMMAND_VARIANT)[keyof typeof GDT_VALVE_COMMAND_VARIANT];

/** Numeric enum variants for GDT valve action values. */
export const GDT_VALVE_TARGET_VARIANT = {
	Open: 0,
	Closed: 1,
	Unknown: 2,
} as const;

/** Wire labels paired with the non-valve command variants. */
export const GDT_COMMAND_NAME = {
	Safe: "Safe",
	Fire: "Fire",
	Ping: "Ping",
} as const;
