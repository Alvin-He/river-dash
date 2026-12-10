import type { GlobalDataTable } from "@river-dash/global-data-source";
import type { Transport } from "@river-dash/global-data-source/network_stream";
import { TopicOpenMode } from "@river-dash/global-data-source/literals";
import { EventTopicUpdate, type TopicRead, type TopicRW } from "@river-dash/global-data-source/topic";
import { ADT, Enum, Group, Message, U32, type Any } from "@river-dash/global-data-source/types";
import { canRequestValve } from "./modeRules";
import { GDT_STAND_TOPICS, GDT_VALVE_COMMANDS, GDT_VALVE_REPORTS } from "./gdtStandTopicNames";
import type { FireTiming } from "./fireTiming";
import { validateFireTiming } from "./fireTiming";
import type {
	AcceptedMockMode,
	AcceptedMockValve,
	PendingMockRequest,
	StandSimulator,
} from "./MockStand";
import { OPERATING_MODES, VALVES, type OperatingMode, type ValveId, type ValveState, type MockCommandResponse, type Unsubscribe } from "./topics";

const AUTO_STEP_DELAY_MS = 120;
const VALVE_BY_COMMAND = new Map(Object.entries(GDT_VALVE_COMMANDS).map(([id, variant]) => [variant, id as ValveId]));

function enumValue(variants: readonly string[], active: number): Enum {
	const value = new Enum();
	variants.forEach((name, index) => value.associate(index, name, undefined, undefined));
	if (active >= 0) value.set_active(active)._unsafeUnwrap();
	return value;
}

function primitive(value: unknown): unknown {
	if (value !== null && typeof value === "object" && "get" in value && typeof value.get === "function") return value.get();
	return value;
}

function groupValues(value: unknown): unknown[] | undefined {
	if (value instanceof Group) return value.map(({ value: item }) => item);
	return Array.isArray(value) ? value : undefined;
}

function modeFromTopic(value: unknown): OperatingMode | null {
	if (value instanceof Enum) return OPERATING_MODES[value.get_active()?.discriminant ?? -1] ?? null;
	const variant = value !== null && typeof value === "object" ? (value as { variant?: unknown }).variant : undefined;
	return typeof variant === "number" ? OPERATING_MODES[variant] ?? null : null;
}

function numberAt(values: unknown[], index: number): number | undefined {
	const value = primitive(values[index]);
	return typeof value === "bigint" ? Number(value) : typeof value === "number" ? value : undefined;
}

/** Simulates the backend command/report topics locally inside GDT. */
export class GdtDemoStand implements StandSimulator {
	private readonly table: GlobalDataTable<Transport>;
	private readonly commandReader: TopicRead<Any>;
	private readonly modeWriter: TopicRW<Any>;
	private readonly responseWriter: TopicRW<Any>;
	private readonly valveWriters: Record<ValveId, TopicRW<Any>>;
	private readonly requests: PendingMockRequest[] = [];
	private readonly acceptedModes: AcceptedMockMode[] = [];
	private readonly acceptedValves: AcceptedMockValve[] = [];
	private readonly seenIds = new Set<string>();
	private readonly queueListeners = new Set<() => void>();
	private readonly onCommand = () => this.receiveCommand();
	private autoProcessing: boolean;
	private autoTimer: ReturnType<typeof setTimeout> | null = null;
	private disposed = false;

	constructor(table: GlobalDataTable<Transport>, autoProcess = true) {
		this.table = table;
		this.commandReader = table.get_topic(GDT_STAND_TOPICS.command, TopicOpenMode.Read)._unsafeUnwrap();
		this.modeWriter = table.get_topic(GDT_STAND_TOPICS.operatorMode, TopicOpenMode.ReadWriteMany)._unsafeUnwrap();
		this.responseWriter = table.get_topic(GDT_STAND_TOPICS.commandResponse, TopicOpenMode.ReadWriteMany)._unsafeUnwrap();
		this.valveWriters = Object.fromEntries(VALVES.map(({ id }) => [
			id,
			table.get_topic(GDT_VALVE_REPORTS[id], TopicOpenMode.ReadWriteMany)._unsafeUnwrap(),
		])) as Record<ValveId, TopicRW<Any>>;
		this.autoProcessing = autoProcess;
		this.commandReader.addEventListener(EventTopicUpdate.TYPE, this.onCommand);
		this.receiveCommand();
	}

	isAutoProcessing(): boolean { return this.autoProcessing; }
	setAutoProcessing(enabled: boolean): void {
		if (this.disposed || this.autoProcessing === enabled) return;
		this.autoProcessing = enabled;
		if (!enabled && this.autoTimer !== null) clearTimeout(this.autoTimer);
		this.autoTimer = null;
		this.notifyQueue();
	}
	reportMode(mode: OperatingMode): void { this.modeWriter.write_data(this.modeValue(mode)); }
	clearReportedMode(): void { this.modeWriter.write_data(enumValue(OPERATING_MODES, -1)); }
	reportValve(valve: ValveId, state: ValveState): void {
		this.valveWriters[valve].write_data(enumValue(["Open", "Closed", "Unknown"], state === "OPEN" ? 0 : state === "CLOSED" ? 1 : 2));
	}
	clearValveReports(): void {
		for (const writer of Object.values(this.valveWriters)) writer.write_data(enumValue(["Open", "Closed", "Unknown"], -1));
	}
	getPendingRequests(): readonly PendingMockRequest[] { return [...this.requests]; }
	getAcceptedModeReports(): readonly AcceptedMockMode[] { return [...this.acceptedModes]; }
	getAcceptedValveReports(): readonly AcceptedMockValve[] { return [...this.acceptedValves]; }
	subscribeToQueue(listener: () => void): Unsubscribe {
		this.queueListeners.add(listener);
		listener();
		return () => this.queueListeners.delete(listener);
	}

	respondToPending(shouldAccept: boolean): MockCommandResponse | null {
		const index = this.requests.findIndex((request) => request.kind === "MODE" && request.mode === "SAFE");
		const [command] = this.requests.splice(index >= 0 ? index : 0, 1);
		if (!command) return null;
		const reason = shouldAccept ? this.rejectionReason(command) : "Simulated stand rejection";
		const accepted = reason === null;
		const response = {
			id: command.id,
			accepted,
			message: accepted
				? command.kind === "FIRE" ? "Mock Fire request acknowledged; NO firing sequence executed" : `Mock accepted ${this.describe(command)}; no hardware action performed`
				: `Mock rejected ${this.describe(command)}: ${reason}`,
		};
		if (accepted && command.kind === "MODE") this.acceptedModes.push({ id: command.id, mode: command.mode });
		if (accepted && command.kind === "VALVE") this.acceptedValves.push({ id: command.id, valve: command.valve, target: command.target });
		this.publishResponse(command.id, accepted ? 200 : 400, response.message);
		this.notifyQueue();
		return response;
	}

	publishAcceptedModeReport(): AcceptedMockMode | null {
		const accepted = this.acceptedModes.shift();
		if (accepted) this.reportMode(accepted.mode);
		this.notifyQueue();
		return accepted ?? null;
	}
	publishAcceptedValveReport(): AcceptedMockValve | null {
		const accepted = this.acceptedValves.shift();
		if (accepted) this.reportValve(accepted.valve, accepted.target);
		this.notifyQueue();
		return accepted ?? null;
	}
	dispose(): void {
		this.disposed = true;
		if (this.autoTimer !== null) clearTimeout(this.autoTimer);
		this.autoTimer = null;
		this.commandReader.removeEventListener(EventTopicUpdate.TYPE, this.onCommand);
		this.queueListeners.clear();
	}

	private receiveCommand(): void {
		const fields = groupValues(this.commandReader.read_data());
		if (!fields || fields.length !== 2) return;
		const id = primitive(fields[0]);
		const command = fields[1];
		if (typeof id !== "string" || !id || this.seenIds.has(id) || !(command instanceof ADT)) return;
		this.seenIds.add(id);
		const active = command.get_active();
		if (!active) return;
		let request: PendingMockRequest | undefined;
		if (active.discriminant === 0) request = { kind: "MODE", id, mode: "SAFE" };
		else if (active.discriminant === 1 && active.value instanceof Group) {
			const timing = groupValues(active.value);
			if (timing?.length === 3) {
				const burn = numberAt(timing, 0);
				const ignition = numberAt(timing, 1);
				const propellants = numberAt(timing, 2);
				if (burn !== undefined && ignition !== undefined && propellants !== undefined) {
					request = { kind: "FIRE", id, burn_time_micros: burn, ignition_offset_micros: ignition, propellants_offset_micros: propellants };
				}
			}
		} else {
			const valve = VALVE_BY_COMMAND.get(active.discriminant);
			const target = active.value instanceof Enum ? active.value.get_active()?.discriminant : undefined;
			if (valve && (target === 0 || target === 1)) request = { kind: "VALVE", id, valve, target: target === 0 ? "OPEN" : "CLOSED" };
			else if (active.discriminant === 9) {
				this.publishResponse(id, 200, "Demo Ping acknowledged; no action taken");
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

	private rejectionReason(command: PendingMockRequest): string | null {
		const modeTopic = this.table.get_topic(GDT_STAND_TOPICS.operatorMode, TopicOpenMode.Read);
		const mode = modeTopic.isOk() ? modeFromTopic(modeTopic._unsafeUnwrap().read_data()) : null;
		if (command.kind === "MODE") return null;
		if (command.kind === "FIRE") {
			if (mode !== "PRESSURIZATION_FIRE") return `Mock Fire request unavailable in reported mode ${mode ?? "UNKNOWN"}`;
			const errors = validateFireTiming(command as FireTiming);
			return errors.length > 0 ? errors.join("; ") : null;
		}
		return canRequestValve(mode, command.valve) ? null : `Valve ${command.valve} is unavailable in reported mode ${mode ?? "UNKNOWN"}`;
	}
	private publishResponse(id: string, code: number, message: string): void {
		this.responseWriter.write_data(new Group()
			.add_value(new Message(id), "id", Message.TYPE)
			.add_value(U32.from(code)._unsafeUnwrap(), "status_code", U32.TYPE)
			.add_value(new Message(message), "message", Message.TYPE));
	}
	private modeValue(mode: OperatingMode): Enum { return enumValue(OPERATING_MODES, OPERATING_MODES.indexOf(mode)); }
	private describe(command: PendingMockRequest): string {
		if (command.kind === "MODE") return `mode ${command.mode}`;
		if (command.kind === "VALVE") return `valve ${command.valve} ${command.target}`;
		return "simulated Fire timing request";
	}
	private notifyQueue(): void {
		for (const listener of [...this.queueListeners]) listener();
		this.scheduleAutoStep();
	}
	private scheduleAutoStep(): void {
		if (this.disposed || !this.autoProcessing || this.autoTimer !== null || (this.requests.length === 0 && this.acceptedModes.length === 0 && this.acceptedValves.length === 0)) return;
		this.autoTimer = setTimeout(() => {
			this.autoTimer = null;
			if (this.disposed || !this.autoProcessing) return;
			if (this.requests.length > 0) this.respondToPending(true);
			else if (this.acceptedModes.length > 0) this.publishAcceptedModeReport();
			else this.publishAcceptedValveReport();
			this.scheduleAutoStep();
		}, AUTO_STEP_DELAY_MS);
	}
}
