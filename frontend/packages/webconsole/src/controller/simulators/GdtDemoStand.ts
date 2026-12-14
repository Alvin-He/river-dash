import type { GlobalDataTable } from "@river-dash/global-data-source";
import type { Transport } from "@river-dash/global-data-source/network_stream";
import { TopicOpenMode } from "@river-dash/global-data-source/literals";
import {
	EventTopicUpdate,
	type TopicRead,
	type TopicRW,
} from "@river-dash/global-data-source/topic";
import {
	ADT,
	Enum,
	Group,
	Message,
	U32,
	type Any,
} from "@river-dash/global-data-source/types";
import {
	NILE_COMMAND_TOPIC,
	NILE_COMMAND_RESPONSE_TOPIC,
} from "../../protocol/nileTopics";
import { canRequestValve, evaluateModeTransition } from "../modeRules";
import {
	GDT_COMMAND_VARIANT,
	GDT_STAND_TOPICS,
	GDT_VALVE_COMMAND_VARIANT,
	GDT_VALVE_REPORTS,
	GDT_VALVE_TARGET_VARIANT,
	type GdtValveCommandVariant_t,
} from "../../protocol/gdtStandTopics";
import type { FireTiming } from "../fireTiming";
import { validateFireTiming } from "../fireTiming";
import { DEMO_STAND_AUTO_PROCESS_DEFAULT } from "../../config/demoStand";
import type {
	DemoStandAcceptedMode,
	DemoStandAcceptedValve,
	DemoStandPendingRequest,
	DemoStandSimulator,
} from "./standSimulator";
import {
	OPERATING_MODE,
	VALVES,
	COMMAND_KIND,
	VALVE_REPORT_NAME,
	VALVE_STATE,
	VALVE_TARGET,
	type OperatingMode_t,
	type ValveId_t,
	type ValveState_t,
	type DemoCommandResponse,
	type Unsubscribe,
} from "../topics";
import { DEMO_STAND_AUTO_STEP_DELAY_MS } from "../../config/demoStand";

const VALVE_BY_COMMAND = new Map<GdtValveCommandVariant_t, ValveId_t>(
	Object.entries(GDT_VALVE_COMMAND_VARIANT).map(([id, variant]) => [
		variant,
		id as ValveId_t,
	]),
);

/** Handles enum value. */
function enumValue(variants: readonly string[], active: number): Enum {
	const value = new Enum();
	variants.forEach((name, index) =>
		value.associate(index, name, undefined, undefined),
	);
	if (active >= 0) value.set_active(active)._unsafeUnwrap();
	return value;
}

/** Handles primitive. */
function primitive(value: unknown): unknown {
	if (
		value !== null &&
		typeof value === "object" &&
		"get" in value &&
		typeof value.get === "function"
	)
		return value.get();
	return value;
}

/** Handles group values. */
function groupValues(value: unknown): unknown[] | undefined {
	if (value instanceof Group) return value.map(({ value: item }) => item);
	return Array.isArray(value) ? value : undefined;
}

/** Handles mode from topic. */
function modeFromTopic(value: unknown): OperatingMode_t | null {
	if (value instanceof Enum)
		return (
			Object.values(OPERATING_MODE)[value.get_active()?.discriminant ?? -1] ??
			null
		);
	const variant =
		value !== null && typeof value === "object"
			? (value as { variant?: unknown }).variant
			: undefined;
	return typeof variant === "number"
		? (Object.values(OPERATING_MODE)[variant] ?? null)
		: null;
}

/** Handles number at. */
function numberAt(values: unknown[], index: number): number | undefined {
	const value = primitive(values[index]);
	return typeof value === "bigint"
		? Number(value)
		: typeof value === "number"
			? value
			: undefined;
}

/** Simulates the backend command/report topics locally inside GDT. */
export class GdtDemoStand implements DemoStandSimulator {
	private readonly table: GlobalDataTable<Transport>;
	private readonly commandReader: TopicRead<Any>;
	private readonly modeWriter: TopicRW<Any>;
	private readonly responseWriter: TopicRW<Any>;
	private readonly valveWriters: Record<ValveId_t, TopicRW<Any>>;
	private readonly requests: DemoStandPendingRequest[] = [];
	private readonly acceptedModes: DemoStandAcceptedMode[] = [];
	private readonly acceptedValves: DemoStandAcceptedValve[] = [];
	private readonly seenIds = new Set<string>();
	private readonly queueListeners = new Set<() => void>();
	/** Handles command. */
	private readonly onCommand = () => this.receiveCommand();
	private autoProcessing: boolean;
	private autoTimer: ReturnType<typeof setTimeout> | null = null;
	private disposed = false;

	/** Initializes the instance. */
	constructor(
		table: GlobalDataTable<Transport>,
		autoProcess = DEMO_STAND_AUTO_PROCESS_DEFAULT,
	) {
		this.table = table;
		this.commandReader = table
			.get_topic(NILE_COMMAND_TOPIC, TopicOpenMode.Read)
			._unsafeUnwrap();
		this.modeWriter = table
			.get_topic(GDT_STAND_TOPICS.operatorMode, TopicOpenMode.ReadWriteMany)
			._unsafeUnwrap();
		this.responseWriter = table
			.get_topic(NILE_COMMAND_RESPONSE_TOPIC, TopicOpenMode.ReadWriteMany)
			._unsafeUnwrap();
		this.valveWriters = Object.fromEntries(
			VALVES.map(({ id }) => [
				id,
				table
					.get_topic(GDT_VALVE_REPORTS[id], TopicOpenMode.ReadWriteMany)
					._unsafeUnwrap(),
			]),
		) as Record<ValveId_t, TopicRW<Any>>;
		this.autoProcessing = autoProcess;
		this.commandReader.addEventListener(EventTopicUpdate.TYPE, this.onCommand);
		this.receiveCommand();
	}

	/** Checks whether auto processing. */
	isAutoProcessing(): boolean {
		return this.autoProcessing;
	}
	/** Set auto processing. */
	setAutoProcessing(enabled: boolean): void {
		if (this.disposed || this.autoProcessing === enabled) return;
		this.autoProcessing = enabled;
		if (!enabled && this.autoTimer !== null) clearTimeout(this.autoTimer);
		this.autoTimer = null;
		this.notifyQueue();
	}
	/** Report mode. */
	reportMode(mode: OperatingMode_t): void {
		this.modeWriter.write_data(this.modeValue(mode));
	}
	/** Clear reported mode. */
	clearReportedMode(): void {
		this.modeWriter.write_data(enumValue(Object.values(OPERATING_MODE), -1));
	}
	/** Report valve. */
	reportValve(valve: ValveId_t, state: ValveState_t): void {
		this.valveWriters[valve].write_data(
			enumValue(
				Object.values(VALVE_REPORT_NAME),
				state === VALVE_STATE.Open
					? GDT_VALVE_TARGET_VARIANT.Open
					: state === VALVE_STATE.Closed
						? GDT_VALVE_TARGET_VARIANT.Closed
						: GDT_VALVE_TARGET_VARIANT.Unknown,
			),
		);
	}
	/** Clear valve reports. */
	clearValveReports(): void {
		for (const writer of Object.values(this.valveWriters))
			writer.write_data(enumValue(Object.values(VALVE_REPORT_NAME), -1));
	}
	/** Returns pending requests. */
	getPendingRequests(): readonly DemoStandPendingRequest[] {
		return [...this.requests];
	}
	/** Returns accepted mode reports. */
	getAcceptedModeReports(): readonly DemoStandAcceptedMode[] {
		return [...this.acceptedModes];
	}
	/** Returns accepted valve reports. */
	getAcceptedValveReports(): readonly DemoStandAcceptedValve[] {
		return [...this.acceptedValves];
	}
	/** Subscribes to queue changes and immediately emits the current snapshot. */
	subscribeToQueue(listener: () => void): Unsubscribe {
		this.queueListeners.add(listener);
		listener();
		return () => this.queueListeners.delete(listener);
	}

	/** Resolves one queued request without publishing its later simulated report. */
	respondToPending(shouldAccept: boolean): DemoCommandResponse | null {
		const index = this.nextRequestIndex();
		const [command] = this.requests.splice(index >= 0 ? index : 0, 1);
		if (!command) return null;
		const reason = shouldAccept
			? this.rejectionReason(command)
			: "Simulated stand rejection";
		const accepted = reason === null;
		const response = {
			id: command.id,
			accepted,
			message: accepted
				? command.kind === COMMAND_KIND.Fire
					? "Demo Fire request acknowledged; NO firing sequence executed"
					: `Demo accepted ${this.describe(command)}; no hardware action performed`
				: `Demo rejected ${this.describe(command)}: ${reason}`,
		};
		if (
			accepted &&
			command.kind === COMMAND_KIND.Mode &&
			command.mode === OPERATING_MODE.Safe &&
			this.autoProcessing
		)
			this.cancelSupersededBySafe();
		if (accepted && command.kind === COMMAND_KIND.Mode)
			this.acceptedModes.push({ id: command.id, mode: command.mode });
		if (accepted && command.kind === COMMAND_KIND.Valve)
			this.acceptedValves.push({
				id: command.id,
				valve: command.valve,
				target: command.target,
			});
		this.publishResponse(command.id, accepted ? 200 : 400, response.message);
		this.notifyQueue();
		return response;
	}

	/** Publish accepted mode report. */
	publishAcceptedModeReport(): DemoStandAcceptedMode | null {
		const accepted = this.acceptedModes.shift();
		if (accepted) this.reportMode(accepted.mode);
		this.notifyQueue();
		return accepted ?? null;
	}
	/** Publish accepted valve report. */
	publishAcceptedValveReport(): DemoStandAcceptedValve | null {
		const accepted = this.acceptedValves.shift();
		if (accepted) this.reportValve(accepted.valve, accepted.target);
		this.notifyQueue();
		return accepted ?? null;
	}
	/** Releases resources owned by this object. */
	dispose(): void {
		this.disposed = true;
		if (this.autoTimer !== null) clearTimeout(this.autoTimer);
		this.autoTimer = null;
		this.commandReader.removeEventListener(
			EventTopicUpdate.TYPE,
			this.onCommand,
		);
		this.queueListeners.clear();
	}

	/** Receive command. */
	private receiveCommand(): void {
		const fields = groupValues(this.commandReader.read_data());
		if (!fields || fields.length === 0) return;
		const id = primitive(fields[0]);
		if (typeof id !== "string" || !id || this.seenIds.has(id)) return;
		this.seenIds.add(id);
		if (fields.length !== 2 || !(fields[1] instanceof ADT)) {
			this.publishResponse(id, 400, "Unrecognized demo command payload");
			return;
		}
		const command = fields[1];
		const active = command.get_active();
		if (!active) {
			this.publishResponse(id, 400, "Unrecognized demo command payload");
			return;
		}
		let request: DemoStandPendingRequest | undefined;
		if (active.discriminant === GDT_COMMAND_VARIANT.Safe)
			request = { kind: COMMAND_KIND.Mode, id, mode: OPERATING_MODE.Safe };
		else if (
			active.discriminant === GDT_COMMAND_VARIANT.Fire &&
			active.value instanceof Group
		) {
			const timing = groupValues(active.value);
			if (timing?.length === 3) {
				const burn = numberAt(timing, 0);
				const ignition = numberAt(timing, 1);
				const propellants = numberAt(timing, 2);
				if (
					burn !== undefined &&
					ignition !== undefined &&
					propellants !== undefined
				) {
					request = {
						kind: COMMAND_KIND.Fire,
						id,
						burn_time_micros: burn,
						ignition_offset_micros: ignition,
						propellants_offset_micros: propellants,
					};
				}
			}
		} else {
			const valve = VALVE_BY_COMMAND.get(
				active.discriminant as GdtValveCommandVariant_t,
			);
			const target =
				active.value instanceof Enum
					? active.value.get_active()?.discriminant
					: undefined;
			if (
				valve &&
				(target === GDT_VALVE_TARGET_VARIANT.Open ||
					target === GDT_VALVE_TARGET_VARIANT.Closed)
			)
				request = {
					kind: COMMAND_KIND.Valve,
					id,
					valve,
					target:
						target === GDT_VALVE_TARGET_VARIANT.Open
							? VALVE_TARGET.Open
							: VALVE_TARGET.Closed,
				};
			else if (active.discriminant === GDT_COMMAND_VARIANT.Ping) {
				this.publishResponse(
					id,
					200,
					"Demo Ping acknowledged; no action taken",
				);
				return;
			}
		}
		if (!request) {
			this.publishResponse(id, 400, "Unrecognized demo command payload");
			return;
		}
		this.requests.push(request);
		this.notifyQueue();
	}

	/** Handles rejection reason. */
	private rejectionReason(command: DemoStandPendingRequest): string | null {
		const modeTopic = this.table.get_topic(
			GDT_STAND_TOPICS.operatorMode,
			TopicOpenMode.Read,
		);
		const mode = modeTopic.isOk()
			? modeFromTopic(modeTopic._unsafeUnwrap().read_data())
			: null;
		if (command.kind === COMMAND_KIND.Mode) {
			const valveStates = Object.fromEntries(
				VALVES.map(({ id }) => [id, this.valveState(id)]),
			) as Record<ValveId_t, ValveState_t>;
			const result = evaluateModeTransition(mode, command.mode, valveStates);
			return result.eligible ? null : result.reasons.join("; ");
		}
		if (command.kind === COMMAND_KIND.Fire) {
			if (mode !== OPERATING_MODE.PressurizationFire)
				return `Fire request unavailable in reported mode ${mode ?? VALVE_STATE.Unknown}`;
			const errors = validateFireTiming(command as FireTiming);
			return errors.length > 0 ? errors.join("; ") : null;
		}
		return canRequestValve(mode, command.valve)
			? null
			: `Valve ${command.valve} is unavailable in reported mode ${mode ?? VALVE_STATE.Unknown}`;
	}
	/** Publish response. */
	private publishResponse(id: string, code: number, message: string): void {
		this.responseWriter.write_data(
			new Group()
				.add_value(new Message(id), "id", Message.TYPE)
				.add_value(U32.from(code)._unsafeUnwrap(), "status_code", U32.TYPE)
				.add_value(new Message(message), "message", Message.TYPE),
		);
	}
	/** Handles mode value. */
	private modeValue(mode: OperatingMode_t): Enum {
		const operatingModes = Object.values(OPERATING_MODE);
		return enumValue(operatingModes, operatingModes.indexOf(mode));
	}
	/** Handles describe. */
	private describe(command: DemoStandPendingRequest): string {
		if (command.kind === COMMAND_KIND.Mode) return `mode ${command.mode}`;
		if (command.kind === COMMAND_KIND.Valve)
			return `valve ${command.valve} ${command.target}`;
		return "simulated Fire timing request";
	}
	/** Notify queue. */
	private notifyQueue(): void {
		for (const listener of [...this.queueListeners]) listener();
		this.scheduleAutoStep();
	}
	/** Schedule auto step. */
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
			if (this.hasSafeRequest()) this.respondToPending(true);
			else if (this.acceptedModes.length > 0) this.publishAcceptedModeReport();
			else if (this.acceptedValves.length > 0)
				this.publishAcceptedValveReport();
			else if (this.requests.length > 0) this.respondToPending(true);
			this.scheduleAutoStep();
		}, DEMO_STAND_AUTO_STEP_DELAY_MS);
	}

	/** Selects SAFE first while preserving arrival order for other requests. */
	private nextRequestIndex(): number {
		const safeIndex = this.requests.findIndex(
			(request) =>
				request.kind === COMMAND_KIND.Mode &&
				request.mode === OPERATING_MODE.Safe,
		);
		return safeIndex >= 0 ? safeIndex : this.requests.length > 0 ? 0 : -1;
	}

	/** Reports whether SAFE is waiting so auto-processing gives it priority. */
	private hasSafeRequest(): boolean {
		return this.requests.some(
			(request) =>
				request.kind === COMMAND_KIND.Mode &&
				request.mode === OPERATING_MODE.Safe,
		);
	}

	/** Automatic SAFE supersedes older queued/accepted work so stale reports cannot follow it. */
	private cancelSupersededBySafe(): void {
		const canceled = [...this.requests];
		this.requests.length = 0;
		this.acceptedModes.length = 0;
		this.acceptedValves.length = 0;
		for (const request of canceled) {
			this.publishResponse(request.id, 400, "Demo request superseded by SAFE");
		}
	}

	/** Decodes one current valve report, treating absent/unknown values conservatively. */
	private valveState(id: ValveId_t): ValveState_t {
		const topic = this.table.get_topic(
			GDT_VALVE_REPORTS[id],
			TopicOpenMode.Read,
		);
		if (!topic.isOk()) return VALVE_STATE.Unknown;
		const report = topic._unsafeUnwrap().read_data();
		if (report instanceof Enum) {
			const active = report.get_active()?.discriminant;
			if (active === GDT_VALVE_TARGET_VARIANT.Open) return VALVE_STATE.Open;
			if (active === GDT_VALVE_TARGET_VARIANT.Closed) return VALVE_STATE.Closed;
		}
		return VALVE_STATE.Unknown;
	}
}
