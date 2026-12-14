import type { ValveId_t } from "../contracts/valveIds";

/** Canonical NILE/GDT wire topic names used by the browser. */
export const NILE_TOPICS = {
	command: "nile_stand_command",
	commandResponse: "nile_stand_command_response",
	streamAddress: "nile_stand_stream_addr",
	commandAddress: "nile_stand_command_addr",
	streamAlive: "nile_stand_stream_alive",
	commandAlive: "nile_stand_command_alive",
	log: "nile_messages",
	operatorMode: "nile_operator_mode",
} as const;

/** Canonical backend report topics for each stable NILE valve identifier. */
export const NILE_VALVE_REPORT_TOPICS = {
	OP: "Valve_Ox_Pressure",
	OV: "Valve_Ox_Vent",
	OR: "Valve_Ox_Run",
	OF: "Valve_Ox_Fill",
	FP: "Valve_Fuel_Pressure",
	FV: "Valve_Fuel_Vent",
	FR: "Valve_Fuel_Run",
} as const satisfies Readonly<Record<ValveId_t, string>>;

/** Named aliases derived from the canonical topic registry. */
export const NILE_COMMAND_TOPIC = NILE_TOPICS.command;
export const NILE_COMMAND_RESPONSE_TOPIC = NILE_TOPICS.commandResponse;
export const STREAM_ADDRESS_TOPIC = NILE_TOPICS.streamAddress;
export const COMMAND_ADDRESS_TOPIC = NILE_TOPICS.commandAddress;
export const LOG_TOPIC = NILE_TOPICS.log;
export const STREAM_ALIVE_TOPIC = NILE_TOPICS.streamAlive;
export const COMMAND_ALIVE_TOPIC = NILE_TOPICS.commandAlive;
