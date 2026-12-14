/** Stable NILE valve handles shared by protocol and controller layers. */
export const VALVE_IDS = ["OP", "OV", "OR", "OF", "FP", "FV", "FR"] as const;
export type ValveId_t = (typeof VALVE_IDS)[number];
