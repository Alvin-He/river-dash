/**
 * Valve handles defined by nile-common/src/comms/commands/controls.rs.
 *
 * Each id is the two-character handle carried by NILE OpenValve/CloseValve
 * commands. The controller resolves these identifiers through the declared
 * backend command variants; reports can be unavailable.
 *
 * The `system` and `group` fields classify valves for the console mode policy;
 * they do not authorize hardware commands or imply reported valve state.
 * The Rust constants spell "OXODIZER"; UI labels use "Oxidizer", while the
 * two-byte valve handles remain identical to the source protocol.
 */
export const VALVES = [
	{
		id: "OP",
		label: "Oxidizer pressure",
		system: "OXIDIZER",
		group: "PRESSURE",
	},
	{ id: "OV", label: "Oxidizer vent", system: "OXIDIZER", group: "VENT" },
	{ id: "OR", label: "Oxidizer run", system: "OXIDIZER", group: "RUN" },
	{ id: "OF", label: "Oxidizer fill", system: "OXIDIZER", group: "FILL" },
	{ id: "FP", label: "Fuel pressure", system: "FUEL", group: "PRESSURE" },
	{ id: "FV", label: "Fuel vent", system: "FUEL", group: "VENT" },
	{ id: "FR", label: "Fuel run", system: "FUEL", group: "RUN" },
] as const;

export type { ValveId_t } from "../contracts/valveIds";

/** Runtime check used at the UI boundary before issuing valve requests. */
export function isValveId(value: string): value is ValveId_t {
	return VALVES.some((valve) => valve.id === value);
}
import type { ValveId_t } from "../contracts/valveIds";
