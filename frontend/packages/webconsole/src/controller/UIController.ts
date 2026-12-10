import { validateFireTiming, type FireTiming } from "./fireTiming";
import { canRequestValve, evaluateModeTransition } from "./modeRules";
import {
	isOperatingMode,
	isValveId,
	TOPICS,
	type MockCommandResponse,
	type OperatingMode,
	type TopicReader,
	type TopicWriter,
	type Unsubscribe,
	type ValveId,
	type ValveStates,
} from "./topics";
import type { OperatorEventLog } from "./OperatorEventLog";

// Retain the existing public export for modules that import from UIController.
export { canRequestValve } from "./modeRules";

/** A request awaiting a provider response or a separate reported state update. */
export type CommandActivity =
	| {
			id: string;
			kind: "MODE";
			target: OperatingMode;
			status: "SENT" | "ACCEPTED" | "UNCERTAIN";
	  }
	| {
			id: string;
			kind: "VALVE";
			valve: ValveId;
			target: "OPEN" | "CLOSED";
			status: "SENT" | "ACCEPTED" | "UNCERTAIN";
	  }
	| {
			id: string;
			kind: "FIRE";
			timing: FireTiming;
			status: "SENT" | "ACCEPTED" | "UNCERTAIN";
	  };

/**
 * Recent lifecycle record for a single request.
 * REPORTED means a later matching topic value was observed; it is not proof
 * of physical execution or of causal connection to the command.
 */
export type CommandStatus =
	"SENT" | "APPLIED" | "ACCEPTED" | "REPORTED" | "REJECTED" | "SEND_FAILED" | "UNCERTAIN";

export type CommandRecord =
	| {
			id: string;
			kind: "MODE";
			target: OperatingMode;
			status: CommandStatus;
			detail: string;
			updatedAt: string;
	  }
	| {
			id: string;
			kind: "VALVE";
			valve: ValveId;
			target: "OPEN" | "CLOSED";
			status: CommandStatus;
			detail: string;
			updatedAt: string;
	  }
	| {
			id: string;
			kind: "FIRE";
			timing: FireTiming;
			status: CommandStatus;
			detail: string;
			updatedAt: string;
	  };

/** UI modules depend on this interface, not the topic store or simulator. */
export interface UIController {
	getReportedMode(): OperatingMode | null;
	subscribeToMode(callback: (mode: OperatingMode | null) => void): Unsubscribe;
	getValveStates(): ValveStates | null;
	subscribeToValves(
		callback: (states: ValveStates | null) => void,
	): Unsubscribe;
	getCommandActivity(): readonly CommandActivity[];
	getCommandHistory(): readonly CommandRecord[];
	subscribeToCommandHistory(
		callback: (history: readonly CommandRecord[]) => void,
	): Unsubscribe;
	subscribeToCommandActivity(
		callback: (activity: readonly CommandActivity[]) => void,
	): Unsubscribe;
	dispose(): void;
	requestMode(mode: OperatingMode): string;
	requestValve(valve: ValveId, target: "OPEN" | "CLOSED"): string;
	/** Demo submits to the simulator; Live submits the backend Fire command. */
	requestFire(timing: FireTiming): string;
}

/**
 * Transport-facing UI facade. A sent or accepted request does not change
 * reported mode or valve state. Only independent stand reports do that.
 * All frontend checks are advisory; real stand interlocks are external.
 */
export class TopicUIController implements UIController {
	private nextCommandId = 1;
	private readonly provider: "demo" | "live";
	private readonly commandIdFactory?: () => string;
	private readonly modeChangesLocal: boolean;
	private readonly pending = new Map<string, CommandActivity>();
	private readonly valveReportsObservedBeforeResponse = new Set<string>();
	private readonly history = new Map<string, CommandRecord>();
	private readonly historyListeners = new Set<
		(history: readonly CommandRecord[]) => void
	>();
	private readonly historyLimit = 100;
	private readonly activityListeners = new Set<
		(activity: readonly CommandActivity[]) => void
	>();
	private readonly sourceUnsubscribes: Unsubscribe[] = [];

	private readonly reader: TopicReader;
	private readonly writer: TopicWriter;
	private readonly events: OperatorEventLog;

	constructor(
		reader: TopicReader,
		writer: TopicWriter,
		events: OperatorEventLog,
		provider: "demo" | "live" = "demo",
		commandIdFactory?: () => string,
		modeChangesLocal = provider === "live",
	) {
		this.reader = reader;
		this.writer = writer;
		this.events = events;
		this.provider = provider;
		this.commandIdFactory = commandIdFactory;
		this.modeChangesLocal = modeChangesLocal;
		this.sourceUnsubscribes.push(reader.subscribe(TOPICS.reportedMode, (reported) => {
			// An observed report can correlate with one accepted request, but does
			// not establish that the request caused a hardware transition.
			const matchedId = this.observeMatchingReport(
				(request) => request.kind === "MODE" && request.target === reported,
			);
			events.record(
				"REPORT",
				`Stand mode report: ${reported ?? "UNAVAILABLE"}`,
				reported ? "info" : "warning",
				matchedId,
			);
		}));
		this.sourceUnsubscribes.push(reader.subscribe(TOPICS.valveStates, (states) => {
			if (states) {
				const matchedId = this.observeMatchingReport(
					(request) =>
						request.kind === "VALVE" &&
						states[request.valve] === request.target,
				);
				const earlyMatchedId = matchedId === undefined
					? this.observeSentValveReport(states)
					: undefined;
				events.record(
					"REPORT",
					`Valve state report: ${Object.entries(states)
						.map(([id, value]) => `${id}=${value}`)
						.join(", ")}`,
					"info",
					matchedId ?? earlyMatchedId,
				);
			}
		}));
		this.sourceUnsubscribes.push(reader.subscribe(TOPICS.commandResponse, (response) => {
			if (response) this.recordResponse(response);
		}));
	}

	dispose(): void {
		this.sourceUnsubscribes.splice(0).forEach((unsubscribe) => unsubscribe());
	}

	/** Register provider-specific cleanup alongside the source subscriptions. */
	addDisposeHandler(unsubscribe: Unsubscribe): void {
		this.sourceUnsubscribes.push(unsubscribe);
	}

	getReportedMode(): OperatingMode | null {
		const reported = this.reader.read(TOPICS.reportedMode);
		return isOperatingMode(reported) ? reported : null;
	}

	subscribeToMode(callback: (mode: OperatingMode | null) => void): Unsubscribe {
		return this.reader.subscribe(TOPICS.reportedMode, (value) =>
			callback(isOperatingMode(value) ? value : null),
		);
	}

	getValveStates(): ValveStates | null {
		const states = this.reader.read(TOPICS.valveStates);
		// UI consumers must not mutate the shared stand-report snapshot.
		return states ? { ...states } : null;
	}

	subscribeToValves(
		callback: (states: ValveStates | null) => void,
	): Unsubscribe {
		return this.reader.subscribe(TOPICS.valveStates, (states) =>
			callback(states ? { ...states } : null),
		);
	}

	getCommandActivity(): readonly CommandActivity[] {
		return [...this.pending.values()];
	}

	/** Newest first; retained only in this browser session (max 100). */
	getCommandHistory(): readonly CommandRecord[] {
		return [...this.history.values()].reverse();
	}

	subscribeToCommandHistory(
		callback: (history: readonly CommandRecord[]) => void,
	): Unsubscribe {
		this.historyListeners.add(callback);
		callback(this.getCommandHistory());
		return () => {
			this.historyListeners.delete(callback);
		};
	}

	subscribeToCommandActivity(
		callback: (activity: readonly CommandActivity[]) => void,
	): Unsubscribe {
		this.activityListeners.add(callback);
		callback(this.getCommandActivity());
		return () => {
			this.activityListeners.delete(callback);
		};
	}

	requestMode(mode: OperatingMode): string {
		if (!isOperatingMode(mode)) throw new Error("Unrecognized stand mode");
		const assessment = evaluateModeTransition(
			this.getReportedMode(),
			mode,
			this.getValveStates(),
		);
		if (!assessment.eligible) {
			const reason = assessment.reasons.join("; ");
			this.events.record("SYSTEM", `Mode request not sent: ${reason}`, "info");
			throw new Error(reason);
		}
		const id = this.commandId();
		this.events.record(
			"REQUEST",
			`Mode change requested: ${mode} (not confirmed)`,
			"info",
			id,
		);
		const request: CommandActivity = {
			id,
			kind: "MODE",
			target: mode,
			status: "SENT",
		};
		const publish = () =>
			this.writer.publish(TOPICS.requestedMode, { id, mode });
		if (this.modeChangesLocal && mode !== "SAFE") this.publishLocally(request, publish);
		else this.sendTracked(request, publish);
		return id;
	}

	requestValve(valve: ValveId, target: "OPEN" | "CLOSED"): string {
		if (!isValveId(valve) || (target !== "OPEN" && target !== "CLOSED")) {
			throw new Error("Invalid valve request");
		}
		if (!canRequestValve(this.getReportedMode(), valve)) {
			throw new Error("Valve control unavailable in current mode");
		}
		const id = this.commandId();
		this.events.record(
			"REQUEST",
			`${valve}: ${target} requested (not confirmed)`,
			"info",
			id,
		);
		this.sendTracked({ id, kind: "VALVE", valve, target, status: "SENT" }, () =>
			this.writer.publish(TOPICS.valveRequest, { id, valve, target }),
		);
		return id;
	}

	/**
	 * Submit a typed FIRE request through the current provider. Demo routes to
	 * the simulator; Live publishes the backend's NILE Fire command.
	 */
	requestFire(timing: FireTiming): string {
		const errors = validateFireTiming(timing);
		if (errors.length > 0) throw new Error(errors.join("; "));
		if (this.getReportedMode() !== "PRESSURIZATION_FIRE") {
			throw new Error(
				"Fire request available only in reported PRESSURIZATION_FIRE mode",
			);
		}
		const id = this.commandId();
		this.events.record(
			"REQUEST",
			this.provider === "demo"
				? `Mock Fire timing request: burn=${timing.burn_time_micros}µs, ignition offset=${timing.ignition_offset_micros}µs, propellant offset=${timing.propellants_offset_micros}µs (no hardware)`
				: `Live Fire command requested: burn=${timing.burn_time_micros}µs, ignition offset=${timing.ignition_offset_micros}µs, propellant offset=${timing.propellants_offset_micros}µs`,
			"info",
			id,
		);
		this.sendTracked(
			{ id, kind: "FIRE", timing: { ...timing }, status: "SENT" },
			() => this.writer.publish(TOPICS.fireRequest, { id, ...timing }),
		);
		return id;
	}

	private commandId(): string {
		return this.commandIdFactory?.() ?? `${this.provider}-${this.nextCommandId++}`;
	}

	/** Register an individual request before publishing it. */
	private sendTracked(request: CommandActivity, publish: () => void | Promise<void>): void {
		this.pending.set(request.id, request);
		this.updateHistory(request, "SENT", `Request submitted to ${this.provider} transport`);
		this.notifyActivity();
		try {
			const result = publish();
			if (result) void result.catch((error: unknown) => this.recordSendFailure(request, error));
		} catch (error) {
			this.recordSendFailure(request, error);
			throw error;
		}
	}

	private recordSendFailure(request: CommandActivity, error: unknown): void {
		const current = this.pending.get(request.id);
		if (!current || current.status === "ACCEPTED") return;
		this.pending.delete(request.id);
		this.valveReportsObservedBeforeResponse.delete(request.id);
		const reason = error instanceof Error ? error.message : String(error);
		this.updateHistory(request, "SEND_FAILED", reason);
		this.events.record("SYSTEM", `Request could not be published: ${reason}`, "error", request.id);
		this.notifyActivity();
	}

	/** A disconnected transport cannot establish the outcome of an outstanding request. */
	markOutstandingUncertain(): void {
		for (const request of this.pending.values()) {
			if (request.status === "UNCERTAIN") continue;
			const acknowledged = request.status === "ACCEPTED";
			if (acknowledged) this.pending.delete(request.id);
			else this.pending.set(request.id, { ...request, status: "UNCERTAIN" });
			this.valveReportsObservedBeforeResponse.delete(request.id);
			const detail = acknowledged
				? "Response received; connection lost before a matching state report"
				: "Connection lost before a response; not retried";
			this.updateHistory(request, "UNCERTAIN", detail);
			this.events.record("SYSTEM", detail, "warning", request.id);
		}
		this.notifyActivity();
	}

	/** Complete frontend-enforced mode selection without awaiting a backend response. */
	private publishLocally(request: CommandActivity, publish: () => void | Promise<void>): void {
		try {
			const result = publish();
			if (result) {
				void result.then(() => this.updateHistory(request, "APPLIED", "Operator mode updated locally"), (error: unknown) => {
					const detail = error instanceof Error ? error.message : String(error);
					this.updateHistory(request, "SEND_FAILED", detail);
					this.events.record("SYSTEM", detail, "error", request.id);
				});
				return;
			}
			this.updateHistory(
				request,
				"APPLIED",
				"Operator mode updated locally; no backend acknowledgement required",
			);
		} catch (error) {
			const reason = error instanceof Error ? error.message : String(error);
			this.updateHistory(request, "SEND_FAILED", reason);
			this.events.record(
				"SYSTEM",
				`Mode could not be applied locally: ${reason}`,
				"error",
				request.id,
			);
			throw error;
		}
	}

	private recordResponse(response: MockCommandResponse): void {
		const activity = this.pending.get(response.id);
		if (activity) {
			if (response.accepted) {
				// FIRE has no reported-state topic in this mock. A response is its
				// terminal simulator outcome, not confirmation of a real firing.
				if (activity.kind === "FIRE" || (activity.kind === "MODE" && this.modeChangesLocal)) {
					this.pending.delete(response.id);
					this.updateHistory(activity, "ACCEPTED", response.message);
				} else if (
					activity.kind === "VALVE" &&
					this.valveReportsObservedBeforeResponse.delete(response.id) &&
					this.reader.read(TOPICS.valveStates)?.[activity.valve] === activity.target
				) {
					this.pending.delete(response.id);
					this.updateHistory(
						activity,
						"REPORTED",
						`Matching ${this.provider} valve report arrived before the accepted response`,
					);
				} else {
					this.pending.set(response.id, { ...activity, status: "ACCEPTED" });
					this.updateHistory(activity, "ACCEPTED", response.message);
				}
			} else {
				this.pending.delete(response.id);
				this.valveReportsObservedBeforeResponse.delete(response.id);
				this.updateHistory(activity, "REJECTED", response.message);
			}
			this.notifyActivity();
		}
		this.events.record(
			"RESPONSE",
			`${response.accepted ? "Accepted" : "Rejected"}: ${response.message}`,
			response.accepted ? "info" : "error",
			response.id,
		);
	}

	/** Remember matching valve reports received after send but before response. */
	private observeSentValveReport(states: ValveStates): string | undefined {
		for (const request of this.pending.values()) {
			if (
				request.kind === "VALVE" &&
				request.status === "SENT" &&
				states[request.valve] === request.target
			) {
				this.valveReportsObservedBeforeResponse.add(request.id);
				return request.id;
			}
		}
		return undefined;
	}

	/**
	 * Match only the oldest accepted request, never all similar requests. Topic
	 * reports have no request ID, so the match is informational, not causal.
	 */
	private observeMatchingReport(
		matches: (request: CommandActivity) => boolean,
	): string | undefined {
		for (const request of this.pending.values()) {
			if (request.status !== "ACCEPTED" || !matches(request)) continue;
			this.pending.delete(request.id);
			this.updateHistory(
				request,
				"REPORTED",
				`Later matching ${this.provider} topic report observed`,
			);
			this.notifyActivity();
			return request.id;
		}
		return undefined;
	}

	/** Keep the most recent 100 outcomes, notifying controls on every change. */
	private updateHistory(
		activity: CommandActivity,
		status: CommandRecord["status"],
		detail: string,
	): void {
		const record: CommandRecord = {
			...activity,
			status,
			detail,
			updatedAt: new Date().toISOString(),
		};
		this.history.delete(activity.id);
		this.history.set(activity.id, record);
		if (this.history.size > this.historyLimit) {
			const oldestId = this.history.keys().next().value;
			if (oldestId !== undefined) this.history.delete(oldestId);
		}
		const snapshot = this.getCommandHistory();
		for (const listener of [...this.historyListeners]) listener(snapshot);
	}

	private notifyActivity(): void {
		const snapshot = this.getCommandActivity();
		for (const listener of [...this.activityListeners]) listener(snapshot);
	}
}
