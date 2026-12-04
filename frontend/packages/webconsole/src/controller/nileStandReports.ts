import type { StandReportBindings } from "./liveStandController";
import { STREAM_ALIVE_TOPIC } from "../data/standConnectionTopics";

/** NILE stand stream reports and River Dash's stream connection report. */
export const NILE_STAND_REPORTS: StandReportBindings = {
	valveStates: "Valve States",
	classification: "System State Class",
	streamAlive: STREAM_ALIVE_TOPIC,
	// NILE 2.3.0 declares Fuel Fill but publishes the oxidizer fill state.
	ambiguousValveLabels: ["Fuel Fill Valve"],
};
