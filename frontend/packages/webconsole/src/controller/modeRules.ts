import {
	OPERATING_MODE,
	VALVE_STATE,
	VALVE_TARGET,
	type OperatingMode_t,
	type ValveId_t,
	type ValveStates,
	type ValveTarget_t,
} from "./topics";
import { VALVES } from "./valves";

/**
 * Frontend-only advisory interpretation of the NILE console specification's
 * mode preconditions and postconditions (Controls, page 5).
 *
 * It is not a stand interlock, a transition sequencer, or proof of a valve's
 * physical position. In particular, a SAFE request has no valve prerequisites
 * and does NOT imply that all valves close.
 */
export interface ModeTransitionAssessment {
	eligible: boolean;
	/** Human-readable unmet conditions for an ordinary transition. */
	reasons: string[];
}

type ValveReport = ValveStates | null;

const ALL_VALVES = VALVES.map(({ id }) => id);
const RUN_VALVES = VALVES.filter(({ group }) => group === "RUN").map(
	({ id }) => id,
);
const PRESSURE_VALVES = VALVES.filter(({ group }) => group === "PRESSURE").map(
	({ id }) => id,
);
const VENT_VALVES = VALVES.filter(({ group }) => group === "VENT").map(
	({ id }) => id,
);
const OXIDIZER_FILL_VALVE: ValveId_t = "OF";

/**
 * Manual valve permissions for each simulated operating mode.
 *
 * These permissions come from the NILE console specification, not from the
 * nile-common command protocol. They are UI/simulator policy, not hardware
 * authorization. The stand-side command handler remains authoritative.
 */
const MANUAL_VALVES_BY_MODE: Record<OperatingMode_t, readonly ValveId_t[]> = {
	[OPERATING_MODE.Safe]: [],
	[OPERATING_MODE.Checkout]: ALL_VALVES,
	[OPERATING_MODE.OxFill]: ["OF", "OV"],
	[OPERATING_MODE.PressurizationFire]: ["OP", "OV", "FP", "FV"],
};

/** Whether a manual valve action is available under the mock mode policy. */
export function canRequestValve(
	mode: OperatingMode_t | null,
	valve: ValveId_t,
): boolean {
	return mode !== null && MANUAL_VALVES_BY_MODE[mode].includes(valve);
}

/** Collect each unsatisfied requirement; unknown or absent reports never pass. */
function requireValveStates(
	reports: ValveReport,
	ids: readonly ValveId_t[],
	required: ValveTarget_t,
	context: string,
): string[] {
	return ids.flatMap((id) => {
		const reported = reports?.[id] ?? VALVE_STATE.Unknown;
		return reported === required
			? []
			: [`${context}: ${id} must be ${required} (reported ${reported})`];
	});
}

/** Rules for leaving the *reported* current mode during a normal transition. */
function exitRequirements(
	mode: OperatingMode_t,
	reports: ValveReport,
): string[] {
	switch (mode) {
		case OPERATING_MODE.OxFill:
			return requireValveStates(
				reports,
				ALL_VALVES,
				VALVE_TARGET.Closed,
				"OX_FILL exit",
			);
		case OPERATING_MODE.PressurizationFire:
			return requireValveStates(
				reports,
				RUN_VALVES,
				VALVE_TARGET.Closed,
				"PRESSURIZATION_FIRE exit",
			);
		case OPERATING_MODE.Safe:
		case OPERATING_MODE.Checkout:
			// The NILE specification does not list ordinary exit requirements here.
			return [];
	}
}

/** Rules for entering a requested mode; never automatically move a valve. */
function entryRequirements(
	mode: OperatingMode_t,
	reports: ValveReport,
): string[] {
	switch (mode) {
		case OPERATING_MODE.OxFill:
			return requireValveStates(
				reports,
				ALL_VALVES,
				VALVE_TARGET.Closed,
				"OX_FILL entry",
			);
		case OPERATING_MODE.PressurizationFire:
			return [
				...requireValveStates(
					reports,
					PRESSURE_VALVES,
					VALVE_TARGET.Closed,
					"PRESSURIZATION_FIRE entry",
				),
				...requireValveStates(
					reports,
					RUN_VALVES,
					VALVE_TARGET.Closed,
					"PRESSURIZATION_FIRE entry",
				),
				...requireValveStates(
					reports,
					[OXIDIZER_FILL_VALVE],
					VALVE_TARGET.Closed,
					"PRESSURIZATION_FIRE entry",
				),
				...requireValveStates(
					reports,
					VENT_VALVES,
					VALVE_TARGET.Open,
					"PRESSURIZATION_FIRE entry",
				),
			];
		case OPERATING_MODE.Safe:
		case OPERATING_MODE.Checkout:
			// No entry valve conditions are specified for these modes.
			return [];
	}
}

/** Check whether the currently selected mode's entry valve conditions hold. */
export function auditModeEntryPreconditions(
	mode: OperatingMode_t,
	reports: ValveReport,
): string[] {
	return entryRequirements(mode, reports);
}

/**
 * Assess whether to *offer* an ordinary mode request in the mock dashboard.
 * This checks exit and entry requirements against the same latest reported
 * snapshot; it does not enact intermediate steps. For example, OX_FILL exit
 * (all closed) and PRESSURIZATION_FIRE entry (vents open) cannot both pass a
 * single snapshot. A separate approved transition procedure would be needed.
 *
 * SAFE bypasses all ordinary checks, including unknown reports or mode.
 */
export function evaluateModeTransition(
	reportedMode: OperatingMode_t | null,
	requestedMode: OperatingMode_t,
	valveReports: ValveReport,
): ModeTransitionAssessment {
	if (requestedMode === OPERATING_MODE.Safe)
		return { eligible: true, reasons: [] };

	if (reportedMode === null) {
		return {
			eligible: false,
			reasons: [
				"Reported stand mode is unavailable; only SAFE may be requested",
			],
		};
	}

	if (reportedMode === requestedMode) {
		return { eligible: false, reasons: [`Already reporting ${requestedMode}`] };
	}

	const reasons = [
		...exitRequirements(reportedMode, valveReports),
		...entryRequirements(requestedMode, valveReports),
	];
	return { eligible: reasons.length === 0, reasons };
}
