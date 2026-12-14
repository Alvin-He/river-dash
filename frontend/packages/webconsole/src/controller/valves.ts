import { VALVE_IDS, type ValveId_t } from "../contracts/valveIds";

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
type ValveSystem_t = "OXIDIZER" | "FUEL";
type ValveGroup_t = "PRESSURE" | "VENT" | "RUN" | "FILL";
interface ValveDetails {
	readonly label: string;
	readonly system: ValveSystem_t;
	readonly group: ValveGroup_t;
}

const VALVE_DETAILS_BY_ID: Readonly<Record<ValveId_t, ValveDetails>> = {
	OP: { label: "Oxidizer pressure", system: "OXIDIZER", group: "PRESSURE" },
	OV: { label: "Oxidizer vent", system: "OXIDIZER", group: "VENT" },
	OR: { label: "Oxidizer run", system: "OXIDIZER", group: "RUN" },
	OF: { label: "Oxidizer fill", system: "OXIDIZER", group: "FILL" },
	FP: { label: "Fuel pressure", system: "FUEL", group: "PRESSURE" },
	FV: { label: "Fuel vent", system: "FUEL", group: "VENT" },
	FR: { label: "Fuel run", system: "FUEL", group: "RUN" },
};

/** Combines canonical valve IDs with controller display metadata. */
export const VALVES = VALVE_IDS.map((id) => ({
	id,
	...VALVE_DETAILS_BY_ID[id],
}));

export type { ValveId_t } from "../contracts/valveIds";

/** Runtime check used at the UI boundary before issuing valve requests. */
export function isValveId(value: string): value is ValveId_t {
	return VALVES.some((valve) => valve.id === value);
}
