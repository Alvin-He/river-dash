import { canRequestValve, evaluateModeTransition } from "../modeRules";
import { validateFireTiming } from "../fireTiming";
import {
	TOPICS,
	VALVES,
	COMMAND_KIND,
	OPERATING_MODE,
	VALVE_STATE,
	type MockCommandResponse,
	type FireCommand,
	type ModeCommand,
	type OperatingMode_t,
	type TopicReader,
	type TopicWriter,
	type Unsubscribe,
	type ValveCommand,
	type ValveId_t,
	type ValveState_t,
	type ValveStates,
} from "../topics";
import { MOCK_STAND_AUTO_STEP_DELAY_MS } from "./mockStandConstants";

/** A simulated operator request, not a physical stand command. */
export type PendingMockRequest =
	| ({ kind: typeof COMMAND_KIND.Mode } & ModeCommand)
	| ({ kind: typeof COMMAND_KIND.Valve } & ValveCommand)
	| ({ kind: typeof COMMAND_KIND.Fire } & FireCommand);

/** An accepted mock mode request awaiting a separate simulated mode report. */
export type AcceptedMockMode = Pick<ModeCommand, "id" | "mode">;
/** An accepted mock valve command awaiting a distinct simulated report. */
export type AcceptedMockValve = Pick<ValveCommand, "id" | "valve" | "target">;

/** Separate timers make mock acceptance and mock telemetry distinguishable in the UI. */

export interface MockStandOptions {
	/** Automatically generate mock responses and subsequent simulated reports. */
	autoProcess?: boolean;
}

type MockTopics = TopicReader &
	TopicWriter & {
		clear(topic: typeof TOPICS.reportedMode | typeof TOPICS.valveStates): void;
	};

export interface StandSimulator {
	isAutoProcessing(): boolean;
	setAutoProcessing(enabled: boolean): void;
	reportMode(mode: OperatingMode_t): void;
	clearReportedMode(): void;
	reportValve(valve: ValveId_t, state: ValveState_t): void;
	clearValveReports(): void;
	getPendingRequests(): readonly PendingMockRequest[];
	getAcceptedModeReports(): readonly AcceptedMockMode[];
	getAcceptedValveReports(): readonly AcceptedMockValve[];
	subscribeToQueue(listener: () => void): Unsubscribe;
	/** Evaluate the next mock request, or force a mock rejection. Never changes reported state. */
	respondToPending(shouldAccept: boolean): MockCommandResponse | null;
	/** Publish a simulated stand report for an already accepted mode request. */
	publishAcceptedModeReport(): AcceptedMockMode | null;
	/** Publish a *separate* mock valve telemetry update for one accepted command. */
	publishAcceptedValveReport(): AcceptedMockValve | null;
}

/**
 * Development-only stand simulator. Not a hardware driver or stand interlock.
 *
 * Topic requests are queued in arrival order, with SAFE mode requests evaluated
 * first. Processing a request emits exactly one response. A positive response
 * DOES NOT itself mutate reported mode or valve state. In automatic demo mode,
 * a later timer publishes a *simulated* report; in manual mode an operator
 * must explicitly publish it. Neither path represents physical feedback.
 */
export class MockStand implements StandSimulator {
	private readonly topics: MockTopics;
	private readonly requests: PendingMockRequest[] = [];
	private readonly acceptedModes: AcceptedMockMode[] = [];
	private readonly acceptedValves: AcceptedMockValve[] = [];
	private readonly seenIds = new Set<string>();
	private readonly queueListeners = new Set<() => void>();
	private readonly unsubscribeRequests: Unsubscribe[];
	private autoProcessing: boolean;
	private autoTimer: ReturnType<typeof setTimeout> | null = null;
	private disposed = false;

	/** Initializes the instance. */
	constructor(topics: MockTopics, options: MockStandOptions = {}) {
		this.topics = topics;
		this.autoProcessing = options.autoProcess ?? false;
		// Subscriptions receive the last snapshot on registration. Deduplicate by
		// unique demo request ID so a replay cannot enqueue the same request twice.
		this.unsubscribeRequests = [
			topics.subscribe(TOPICS.requestedMode, (command) => {
				if (command) this.enqueue({ ...command, kind: COMMAND_KIND.Mode });
			}),
			topics.subscribe(TOPICS.valveRequest, (command) => {
				if (command) this.enqueue({ ...command, kind: COMMAND_KIND.Valve });
			}),
			topics.subscribe(TOPICS.fireRequest, (command) => {
				if (command) this.enqueue({ ...command, kind: COMMAND_KIND.Fire });
			}),
		];
	}

	/** Returns whether automatic mock request processing is enabled. */
	isAutoProcessing(): boolean {
		return this.autoProcessing;
	}

	/** Switch between a realistic one-click demo and manual failure testing. */
	setAutoProcessing(enabled: boolean): void {
		if (this.disposed || this.autoProcessing === enabled) return;
		this.autoProcessing = enabled;
		if (!enabled && this.autoTimer !== null) {
			clearTimeout(this.autoTimer);
			this.autoTimer = null;
		}
		this.notifyQueue();
	}

	/** Direct mock telemetry injection; intentionally bypasses transition rules. */
	reportMode(mode: OperatingMode_t): void {
		this.topics.publish(TOPICS.reportedMode, mode);
	}

	/** Removes the current simulated mode report. */
	clearReportedMode(): void {
		this.topics.clear(TOPICS.reportedMode);
	}

	/** Publishes one simulated valve state while preserving other reports. */
	reportValve(valve: ValveId_t, state: ValveState_t): void {
		const current = this.topics.read(TOPICS.valveStates) ?? this.emptyValves();
		this.topics.publish(TOPICS.valveStates, { ...current, [valve]: state });
	}

	/** Removes all simulated valve reports. */
	clearValveReports(): void {
		this.topics.clear(TOPICS.valveStates);
	}

	/** Returns a snapshot of queued requests. */
	getPendingRequests(): readonly PendingMockRequest[] {
		return [...this.requests];
	}

	/** Returns a snapshot of accepted mode requests awaiting reports. */
	getAcceptedModeReports(): readonly AcceptedMockMode[] {
		return [...this.acceptedModes];
	}

	/** Returns a snapshot of accepted valve requests awaiting reports. */
	getAcceptedValveReports(): readonly AcceptedMockValve[] {
		return [...this.acceptedValves];
	}

	/** Subscribes to queue changes and immediately publishes the current snapshot. */
	subscribeToQueue(listener: () => void): Unsubscribe {
		this.queueListeners.add(listener);
		listener();
		return () => this.queueListeners.delete(listener);
	}

	/**
	 * Handle one queued request. This deliberately repeats the frontend policy
	 * check against the LATEST mock reports, so changing reports after a button
	 * click can still produce a rejection. Rejection is always available for
	 * testing. SAFE bypasses ordinary requirements but has no physical effect.
	 */
	respondToPending(shouldAccept: boolean): MockCommandResponse | null {
		const index = this.nextRequestIndex();
		if (index < 0) return null;

		const [command] = this.requests.splice(index, 1);
		const reason = shouldAccept
			? this.rejectionReason(command)
			: "Simulated stand rejection";
		const accepted = reason === null;
		const response = this.createResponse(command, accepted, reason);
		if (accepted) this.recordAcceptedRequest(command);
		this.topics.publish(TOPICS.commandResponse, response);
		this.notifyQueue();
		return response;
	}

	/** Builds the response message for an accepted or rejected mock request. */
	private createResponse(
		command: PendingMockRequest,
		accepted: boolean,
		reason: string | null,
	): MockCommandResponse {
		let message: string;
		if (!accepted) {
			message = `Mock rejected ${this.describe(command)}: ${reason}`;
		} else if (command.kind === COMMAND_KIND.Fire) {
			message = "Mock Fire request acknowledged; NO firing sequence executed";
		} else {
			message = `Mock accepted ${this.describe(command)}; no stand state changed`;
		}
		return { id: command.id, accepted, message };
	}

	/** Queues a separate report for an accepted mode or valve command. */
	private recordAcceptedRequest(command: PendingMockRequest): void {
		if (command.kind === COMMAND_KIND.Mode) {
			if (command.mode === OPERATING_MODE.Safe && this.autoProcessing) {
				// A mock SAFE report must not be followed by stale accepted reports.
				this.cancelSupersededBySafe();
			}
			this.acceptedModes.push({ id: command.id, mode: command.mode });
			return;
		}
		if (command.kind !== COMMAND_KIND.Valve) return;
		this.acceptedValves.push({
			id: command.id,
			valve: command.valve,
			target: command.target,
		});
	}

	/**
	 * Model a separate stand-originated report for the oldest accepted mode.
	 * In auto-demo mode a later timer invokes this method. Otherwise an operator
	 * invokes it manually. Neither case proves that real hardware changed mode.
	 */
	publishAcceptedModeReport(): AcceptedMockMode | null {
		const accepted = this.acceptedModes.shift();
		if (!accepted) return null;
		this.reportMode(accepted.mode);
		this.notifyQueue();
		return accepted;
	}

	/**
	 * Publish a fabricated stand-originated valve report in the browser simulator.
	 * Auto-demo calls this on a later tick; manual mode requires an operator click.
	 * The report is not independently measured physical feedback.
	 */
	publishAcceptedValveReport(): AcceptedMockValve | null {
		const accepted = this.acceptedValves.shift();
		if (!accepted) return null;
		this.reportValve(accepted.valve, accepted.target);
		this.notifyQueue();
		return accepted;
	}

	/** Remove subscriptions when a mock instance is discarded (e.g. in tests). */
	dispose(): void {
		this.disposed = true;
		if (this.autoTimer !== null) clearTimeout(this.autoTimer);
		this.autoTimer = null;
		for (const unsubscribe of this.unsubscribeRequests) unsubscribe();
		this.queueListeners.clear();
	}

	/**
	 * Auto-demo processes one step per timer tick. Request -> response -> report
	 * are separate publications, never a single optimistic state mutation.
	 * A SAFE request takes priority, including over deferred normal reports.
	 */
	private scheduleAutoStep(): void {
		if (
			this.disposed ||
			!this.autoProcessing ||
			this.autoTimer !== null ||
			(this.requests.length === 0 &&
				this.acceptedModes.length === 0 &&
				this.acceptedValves.length === 0)
		)
			return;

		this.autoTimer = setTimeout(() => {
			this.autoTimer = null;
			if (this.disposed || !this.autoProcessing) return;

			this.processNextAutoStep();
			this.scheduleAutoStep();
		}, MOCK_STAND_AUTO_STEP_DELAY_MS);
	}

	/** Performs one automatic action in the established SAFE-first priority order. */
	private processNextAutoStep(): void {
		const hasSafeRequest = this.requests.some(
			(request) =>
				request.kind === COMMAND_KIND.Mode &&
				request.mode === OPERATING_MODE.Safe,
		);
		if (hasSafeRequest) {
			this.respondToPending(true);
			return;
		}
		if (this.acceptedModes.length > 0) {
			this.publishAcceptedModeReport();
			return;
		}
		if (this.acceptedValves.length > 0) {
			this.publishAcceptedValveReport();
			return;
		}
		if (this.requests.length > 0) this.respondToPending(true);
	}

	/** In auto-demo only, SAFE invalidates older unreported mock work. */
	private cancelSupersededBySafe(): void {
		const canceled = [
			...this.acceptedModes,
			...this.acceptedValves,
			...this.requests,
		];
		this.acceptedModes.length = 0;
		this.acceptedValves.length = 0;
		this.requests.length = 0;
		for (const request of canceled) {
			this.topics.publish(TOPICS.commandResponse, {
				id: request.id,
				accepted: false,
				message: "Mock request superseded by SAFE",
			});
		}
	}

	/** Enqueues each request ID at most once and notifies queue subscribers. */
	private enqueue(command: PendingMockRequest): void {
		if (this.seenIds.has(command.id)) return;
		this.seenIds.add(command.id);
		this.requests.push(command);
		this.notifyQueue();
	}

	/** Selects the next request, giving SAFE requests priority over arrival order. */
	private nextRequestIndex(): number {
		// A SAFE request must not wait behind ordinary mock requests.
		const safe = this.requests.findIndex(
			(request) =>
				request.kind === COMMAND_KIND.Mode &&
				request.mode === OPERATING_MODE.Safe,
		);
		if (safe >= 0) return safe;
		return this.requests.length > 0 ? 0 : -1;
	}

	/** Evaluates a request against the latest simulated mode and valve reports. */
	private rejectionReason(command: PendingMockRequest): string | null {
		const mode = this.topics.read(TOPICS.reportedMode) ?? null;
		if (command.kind === COMMAND_KIND.Mode) {
			const result = evaluateModeTransition(
				mode,
				command.mode,
				this.topics.read(TOPICS.valveStates) ?? null,
			);
			return result.eligible ? null : result.reasons.join("; ");
		}
		if (command.kind === COMMAND_KIND.Fire) {
			if (mode !== OPERATING_MODE.PressurizationFire) {
				return `Mock Fire request unavailable in reported mode ${mode ?? VALVE_STATE.Unknown}`;
			}
			const errors = validateFireTiming(command);
			return errors.length > 0 ? errors.join("; ") : null;
		}
		return canRequestValve(mode, command.valve)
			? null
			: `Valve ${command.valve} is unavailable in reported mode ${mode ?? VALVE_STATE.Unknown}`;
	}

	/** Formats a request for the existing simulator response messages. */
	private describe(command: PendingMockRequest): string {
		switch (command.kind) {
			case COMMAND_KIND.Mode:
				return `mode ${command.mode}`;
			case COMMAND_KIND.Valve:
				return `valve ${command.valve} ${command.target}`;
			case COMMAND_KIND.Fire:
				return "simulated Fire timing request";
		}
	}

	/** Creates an UNKNOWN state for each valve when no report snapshot exists. */
	private emptyValves(): ValveStates {
		return Object.fromEntries(
			VALVES.map(({ id }) => [id, VALVE_STATE.Unknown]),
		) as ValveStates;
	}

	/** Notifies queue subscribers and schedules the next automatic step. */
	private notifyQueue(): void {
		for (const listener of [...this.queueListeners]) listener();
		this.scheduleAutoStep();
	}
}
