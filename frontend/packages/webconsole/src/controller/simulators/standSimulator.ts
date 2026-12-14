import type {
	DemoCommandResponse,
	OperatingMode_t,
	Unsubscribe,
	ValveId_t,
	ValveState_t,
} from "../topics";
import type { FireCommand, ModeCommand, ValveCommand } from "../topics";

/** Simulated requests waiting for a Demo decision. */
export type DemoStandPendingRequest =
	| ({ kind: "MODE" } & ModeCommand)
	| ({ kind: "VALVE" } & ValveCommand)
	| ({ kind: "FIRE" } & FireCommand);
/** Accepted mode action waiting for its separate simulated report. */
export type DemoStandAcceptedMode = Pick<ModeCommand, "id" | "mode">;
/** Accepted valve action waiting for its separate simulated report. */
export type DemoStandAcceptedValve = Pick<
	ValveCommand,
	"id" | "valve" | "target"
>;

/** Control surface shared by the application’s GDT-backed Demo simulator. */
export interface DemoStandSimulator {
	/** Returns whether automatic response/report steps are enabled. */
	isAutoProcessing(): boolean;
	/** Enables or disables automatic Demo processing. */
	setAutoProcessing(enabled: boolean): void;
	/** Publishes a simulated operating-mode report directly. */
	reportMode(mode: OperatingMode_t): void;
	/** Clears the current simulated operating-mode report. */
	clearReportedMode(): void;
	/** Publishes one simulated valve report directly. */
	reportValve(valve: ValveId_t, state: ValveState_t): void;
	/** Clears all simulated valve reports. */
	clearValveReports(): void;
	/** Returns a snapshot of queued Demo requests. */
	getPendingRequests(): readonly DemoStandPendingRequest[];
	/** Returns accepted mode actions awaiting simulated reports. */
	getAcceptedModeReports(): readonly DemoStandAcceptedMode[];
	/** Returns accepted valve actions awaiting simulated reports. */
	getAcceptedValveReports(): readonly DemoStandAcceptedValve[];
	/** Subscribes to queue changes and emits the current snapshot immediately. */
	subscribeToQueue(listener: () => void): Unsubscribe;
	/** Accepts or rejects the next queued request without publishing a report. */
	respondToPending(shouldAccept: boolean): DemoCommandResponse | null;
	/** Publishes one accepted mode action as a later simulated report. */
	publishAcceptedModeReport(): DemoStandAcceptedMode | null;
	/** Publishes one accepted valve action as a later simulated report. */
	publishAcceptedValveReport(): DemoStandAcceptedValve | null;
}
