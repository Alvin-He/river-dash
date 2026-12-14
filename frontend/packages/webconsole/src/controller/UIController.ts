import { validateFireTiming, type FireTiming } from "./fireTiming";
import { canRequestValve, evaluateModeTransition } from "./modeRules";
import {
	isOperatingMode,
	isValveId,
	TOPICS,
	COMMAND_KIND,
	COMMAND_STATUS,
	OPERATING_MODE,
	VALVE_TARGET,
	type MockCommandResponse,
	type CommandActivityStatus_t,
	type CommandStatus_t,
	type OperatingMode_t,
	type TopicReader,
	type TopicWriter,
	type Unsubscribe,
	type ValveId_t,
	type ValveTarget_t,
	type ValveStates,
} from "./topics";
import type { OperatorEventWriter } from "../contracts/operatorEvents";
import { EVENT_KIND, EVENT_SEVERITY } from "../config/eventEnums";
import {
	DASHBOARD_PROVIDER_KIND,
	type DashboardProviderKind_t,
} from "../contracts/dashboardProvider";

// Retain the existing public export for modules that import from UIController.
export { canRequestValve } from "./modeRules";

/** A request awaiting a provider response or a separate reported state update. */
export type CommandActivity =
	| {
			id: string;
			kind: typeof COMMAND_KIND.Mode;
			target: OperatingMode_t;
			status: CommandActivityStatus_t;
	  }
	| {
			id: string;
			kind: typeof COMMAND_KIND.Valve;
			valve: ValveId_t;
			target: ValveTarget_t;
			status: CommandActivityStatus_t;
	  }
	| {
			id: string;
			kind: typeof COMMAND_KIND.Fire;
			timing: FireTiming;
			status: CommandActivityStatus_t;
	  };

/**
 * Recent lifecycle record for a single request.
 * REPORTED means a later matching topic value was observed; it is not proof
 * of physical execution or of causal connection to the command.
 */
export type CommandRecord =
	| {
			id: string;
			kind: typeof COMMAND_KIND.Mode;
			target: OperatingMode_t;
			status: CommandStatus_t;
			detail: string;
			updatedAt: string;
	  }
	| {
			id: string;
			kind: typeof COMMAND_KIND.Valve;
			valve: ValveId_t;
			target: ValveTarget_t;
			status: CommandStatus_t;
			detail: string;
			updatedAt: string;
	  }
	| {
			id: string;
			kind: typeof COMMAND_KIND.Fire;
			timing: FireTiming;
			status: CommandStatus_t;
			detail: string;
			updatedAt: string;
	  };

/** UI modules depend on this interface, not the topic store or simulator. */
export interface UIController {
	getReportedMode(): OperatingMode_t | null;
	subscribeToMode(
		callback: (mode: OperatingMode_t | null) => void,
	): Unsubscribe;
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
	requestMode(mode: OperatingMode_t): string;
	requestValve(valve: ValveId_t, target: ValveTarget_t): string;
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
	private readonly provider: DashboardProviderKind_t;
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
	private readonly events: OperatorEventWriter;

	/** Initializes the instance. */
	constructor(
		reader: TopicReader,
		writer: TopicWriter,
		events: OperatorEventWriter,
		provider: DashboardProviderKind_t = DASHBOARD_PROVIDER_KIND.Demo,
		commandIdFactory?: () => string,
		modeChangesLocal = provider === DASHBOARD_PROVIDER_KIND.Live,
	) {
		this.reader = reader;
		this.writer = writer;
		this.events = events;
		this.provider = provider;
		this.commandIdFactory = commandIdFactory;
		this.modeChangesLocal = modeChangesLocal;
		this.sourceUnsubscribes.push(
			reader.subscribe(TOPICS.reportedMode, (reported) => {
				// An observed report can correlate with one accepted request, but does
				// not establish that the request caused a hardware transition.
				const matchedId = this.observeMatchingReport(
					(request) =>
						request.kind === COMMAND_KIND.Mode && request.target === reported,
				);
				events.record(
					EVENT_KIND.Report,
					`Stand mode report: ${reported ?? "UNAVAILABLE"}`,
					reported ? EVENT_SEVERITY.Info : EVENT_SEVERITY.Warning,
					matchedId,
				);
			}),
		);
		this.sourceUnsubscribes.push(
			reader.subscribe(TOPICS.valveStates, (states) => {
				if (states) {
					const matchedId = this.observeMatchingReport(
						(request) =>
							request.kind === COMMAND_KIND.Valve &&
							states[request.valve] === request.target,
					);
					const earlyMatchedId =
						matchedId === undefined
							? this.observeSentValveReport(states)
							: undefined;
					events.record(
						EVENT_KIND.Report,
						`Valve state report: ${Object.entries(states)
							.map(([id, value]) => `${id}=${value}`)
							.join(", ")}`,
						EVENT_SEVERITY.Info,
						matchedId ?? earlyMatchedId,
					);
				}
			}),
		);
		this.sourceUnsubscribes.push(
			reader.subscribe(TOPICS.commandResponse, (response) => {
				if (response) this.recordResponse(response);
			}),
		);
	}

	/** Releases resources owned by this object. */
	dispose(): void {
		this.sourceUnsubscribes.splice(0).forEach((unsubscribe) => unsubscribe());
	}

	/** Register provider-specific cleanup alongside the source subscriptions. */
	addDisposeHandler(unsubscribe: Unsubscribe): void {
		this.sourceUnsubscribes.push(unsubscribe);
	}

	/** Returns reported mode. */
	getReportedMode(): OperatingMode_t | null {
		const reported = this.reader.read(TOPICS.reportedMode);
		return isOperatingMode(reported) ? reported : null;
	}

	/** Subscribes to to mode. */
	subscribeToMode(
		callback: (mode: OperatingMode_t | null) => void,
	): Unsubscribe {
		return this.reader.subscribe(TOPICS.reportedMode, (value) =>
			callback(isOperatingMode(value) ? value : null),
		);
	}

	/** Returns valve states. */
	getValveStates(): ValveStates | null {
		const states = this.reader.read(TOPICS.valveStates);
		// UI consumers must not mutate the shared stand-report snapshot.
		return states ? { ...states } : null;
	}

	/** Subscribes to to valves. */
	subscribeToValves(
		callback: (states: ValveStates | null) => void,
	): Unsubscribe {
		return this.reader.subscribe(TOPICS.valveStates, (states) =>
			callback(states ? { ...states } : null),
		);
	}

	/** Returns command activity. */
	getCommandActivity(): readonly CommandActivity[] {
		return [...this.pending.values()];
	}

	/** Newest first; retained only in this browser session (max 100). */
	getCommandHistory(): readonly CommandRecord[] {
		return [...this.history.values()].reverse();
	}

	/** Subscribes to to command history. */
	subscribeToCommandHistory(
		callback: (history: readonly CommandRecord[]) => void,
	): Unsubscribe {
		this.historyListeners.add(callback);
		callback(this.getCommandHistory());
		return () => {
			this.historyListeners.delete(callback);
		};
	}

	/** Subscribes to to command activity. */
	subscribeToCommandActivity(
		callback: (activity: readonly CommandActivity[]) => void,
	): Unsubscribe {
		this.activityListeners.add(callback);
		callback(this.getCommandActivity());
		return () => {
			this.activityListeners.delete(callback);
		};
	}

	/** Request mode. */
	requestMode(mode: OperatingMode_t): string {
		if (!isOperatingMode(mode)) throw new Error("Unrecognized stand mode");
		const assessment = evaluateModeTransition(
			this.getReportedMode(),
			mode,
			this.getValveStates(),
		);
		if (!assessment.eligible) {
			const reason = assessment.reasons.join("; ");
			this.events.record(
				EVENT_KIND.System,
				`Mode request not sent: ${reason}`,
				EVENT_SEVERITY.Info,
			);
			throw new Error(reason);
		}
		const id = this.commandId();
		this.events.record(
			EVENT_KIND.Request,
			`Mode change requested: ${mode} (not confirmed)`,
			EVENT_SEVERITY.Info,
			id,
		);
		const request: CommandActivity = {
			id,
			kind: COMMAND_KIND.Mode,
			target: mode,
			status: COMMAND_STATUS.Sent,
		};
		/** Handles publish. */
		const publish = () =>
			this.writer.publish(TOPICS.requestedMode, { id, mode });
		if (this.modeChangesLocal && mode !== OPERATING_MODE.Safe)
			this.publishLocally(request, publish);
		else this.sendTracked(request, publish);
		return id;
	}

	/** Request valve. */
	requestValve(valve: ValveId_t, target: ValveTarget_t): string {
		if (
			!isValveId(valve) ||
			(target !== VALVE_TARGET.Open && target !== VALVE_TARGET.Closed)
		) {
			throw new Error("Invalid valve request");
		}
		if (!canRequestValve(this.getReportedMode(), valve)) {
			throw new Error("Valve control unavailable in current mode");
		}
		const id = this.commandId();
		this.events.record(
			EVENT_KIND.Request,
			`${valve}: ${target} requested (not confirmed)`,
			EVENT_SEVERITY.Info,
			id,
		);
		this.sendTracked(
			{
				id,
				kind: COMMAND_KIND.Valve,
				valve,
				target,
				status: COMMAND_STATUS.Sent,
			},
			() => this.writer.publish(TOPICS.valveRequest, { id, valve, target }),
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
		if (this.getReportedMode() !== OPERATING_MODE.PressurizationFire) {
			throw new Error(
				"Fire request available only in reported PRESSURIZATION_FIRE mode",
			);
		}
		const id = this.commandId();
		this.events.record(
			EVENT_KIND.Request,
			this.provider === DASHBOARD_PROVIDER_KIND.Demo
				? `Mock Fire timing request: burn=${timing.burn_time_micros}µs, ignition offset=${timing.ignition_offset_micros}µs, propellant offset=${timing.propellants_offset_micros}µs (no hardware)`
				: `Live Fire command requested: burn=${timing.burn_time_micros}µs, ignition offset=${timing.ignition_offset_micros}µs, propellant offset=${timing.propellants_offset_micros}µs`,
			EVENT_SEVERITY.Info,
			id,
		);
		this.sendTracked(
			{
				id,
				kind: COMMAND_KIND.Fire,
				timing: { ...timing },
				status: COMMAND_STATUS.Sent,
			},
			() => this.writer.publish(TOPICS.fireRequest, { id, ...timing }),
		);
		return id;
	}

	/** Handles command id. */
	private commandId(): string {
		return (
			this.commandIdFactory?.() ?? `${this.provider}-${this.nextCommandId++}`
		);
	}

	/** Register an individual request before publishing it. */
	private sendTracked(
		request: CommandActivity,
		publish: () => void | Promise<void>,
	): void {
		this.pending.set(request.id, request);
		this.updateHistory(
			request,
			COMMAND_STATUS.Sent,
			`Request submitted to ${this.provider} transport`,
		);
		this.notifyActivity();
		try {
			const result = publish();
			if (result)
				void result.catch((error: unknown) =>
					this.recordSendFailure(request, error),
				);
		} catch (error) {
			this.recordSendFailure(request, error);
			throw error;
		}
	}

	/** Handles record send failure. */
	private recordSendFailure(request: CommandActivity, error: unknown): void {
		const current = this.pending.get(request.id);
		if (!current || current.status === COMMAND_STATUS.Accepted) return;
		this.pending.delete(request.id);
		this.valveReportsObservedBeforeResponse.delete(request.id);
		const reason = error instanceof Error ? error.message : String(error);
		this.updateHistory(request, COMMAND_STATUS.SendFailed, reason);
		this.events.record(
			EVENT_KIND.System,
			`Request could not be published: ${reason}`,
			EVENT_SEVERITY.Error,
			request.id,
		);
		this.notifyActivity();
	}

	/** A disconnected transport cannot establish the outcome of an outstanding request. */
	markOutstandingUncertain(): void {
		for (const request of this.pending.values()) {
			if (request.status === COMMAND_STATUS.Uncertain) continue;
			const acknowledged = request.status === COMMAND_STATUS.Accepted;
			if (acknowledged) this.pending.delete(request.id);
			else
				this.pending.set(request.id, {
					...request,
					status: COMMAND_STATUS.Uncertain,
				});
			this.valveReportsObservedBeforeResponse.delete(request.id);
			const detail = acknowledged
				? "Response received; connection lost before a matching state report"
				: "Connection lost before a response; not retried";
			this.updateHistory(request, COMMAND_STATUS.Uncertain, detail);
			this.events.record(
				EVENT_KIND.System,
				detail,
				EVENT_SEVERITY.Warning,
				request.id,
			);
		}
		this.notifyActivity();
	}

	/** Complete frontend-enforced mode selection without awaiting a backend response. */
	private publishLocally(
		request: CommandActivity,
		publish: () => void | Promise<void>,
	): void {
		try {
			const result = publish();
			if (result) {
				void result.then(
					() =>
						this.updateHistory(
							request,
							COMMAND_STATUS.Applied,
							"Operator mode updated locally",
						),
					(error: unknown) => {
						const detail =
							error instanceof Error ? error.message : String(error);
						this.updateHistory(request, COMMAND_STATUS.SendFailed, detail);
						this.events.record(
							EVENT_KIND.System,
							detail,
							EVENT_SEVERITY.Error,
							request.id,
						);
					},
				);
				return;
			}
			this.updateHistory(
				request,
				COMMAND_STATUS.Applied,
				"Operator mode updated locally; no backend acknowledgement required",
			);
		} catch (error) {
			const reason = error instanceof Error ? error.message : String(error);
			this.updateHistory(request, COMMAND_STATUS.SendFailed, reason);
			this.events.record(
				EVENT_KIND.System,
				`Mode could not be applied locally: ${reason}`,
				EVENT_SEVERITY.Error,
				request.id,
			);
			throw error;
		}
	}

	/** Handles record response. */
	private recordResponse(response: MockCommandResponse): void {
		const activity = this.pending.get(response.id);
		if (activity) {
			if (response.accepted) {
				// FIRE has no reported-state topic in this mock. A response is its
				// terminal simulator outcome, not confirmation of a real firing.
				if (
					activity.kind === COMMAND_KIND.Fire ||
					(activity.kind === COMMAND_KIND.Mode && this.modeChangesLocal)
				) {
					this.pending.delete(response.id);
					this.updateHistory(
						activity,
						COMMAND_STATUS.Accepted,
						response.message,
					);
				} else if (
					activity.kind === COMMAND_KIND.Valve &&
					this.valveReportsObservedBeforeResponse.delete(response.id) &&
					this.reader.read(TOPICS.valveStates)?.[activity.valve] ===
						activity.target
				) {
					this.pending.delete(response.id);
					this.updateHistory(
						activity,
						COMMAND_STATUS.Reported,
						`Matching ${this.provider} valve report arrived before the accepted response`,
					);
				} else {
					this.pending.set(response.id, {
						...activity,
						status: COMMAND_STATUS.Accepted,
					});
					this.updateHistory(
						activity,
						COMMAND_STATUS.Accepted,
						response.message,
					);
				}
			} else {
				this.pending.delete(response.id);
				this.valveReportsObservedBeforeResponse.delete(response.id);
				this.updateHistory(activity, COMMAND_STATUS.Rejected, response.message);
			}
			this.notifyActivity();
		}
		this.events.record(
			EVENT_KIND.Response,
			`${response.accepted ? "Accepted" : "Rejected"}: ${response.message}`,
			response.accepted ? EVENT_SEVERITY.Info : EVENT_SEVERITY.Error,
			response.id,
		);
	}

	/** Remember matching valve reports received after send but before response. */
	private observeSentValveReport(states: ValveStates): string | undefined {
		for (const request of this.pending.values()) {
			if (
				request.kind === COMMAND_KIND.Valve &&
				request.status === COMMAND_STATUS.Sent &&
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
			if (request.status !== COMMAND_STATUS.Accepted || !matches(request))
				continue;
			this.pending.delete(request.id);
			this.updateHistory(
				request,
				COMMAND_STATUS.Reported,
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

	/** Notify activity. */
	private notifyActivity(): void {
		const snapshot = this.getCommandActivity();
		for (const listener of [...this.activityListeners]) listener(snapshot);
	}
}
