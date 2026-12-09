import type { ValveId } from "./topics";

export const GDT_STAND_TOPICS = {
	operatorMode: "nile_operator_mode",
	command: "nile_stand_command",
	commandResponse: "nile_stand_command_response",
} as const;

export const GDT_VALVE_REPORTS: Readonly<Record<ValveId, string>> = {
	OP: "Valve_Ox_Pressure",
	OV: "Valve_Ox_Vent",
	OR: "Valve_Ox_Run",
	OF: "Valve_Ox_Fill",
	FP: "Valve_Fuel_Pressure",
	FV: "Valve_Fuel_Vent",
	FR: "Valve_Fuel_Run",
};

export const GDT_VALVE_COMMANDS: Readonly<Record<ValveId, number>> = {
	FP: 2, FR: 3, FV: 4, OF: 5, OP: 6, OR: 7, OV: 8,
};
