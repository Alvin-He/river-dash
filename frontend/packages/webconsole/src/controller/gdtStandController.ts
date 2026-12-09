import { REMOTE_TOPIC_CHANGED, type GlobalDataTable } from "@river-dash/global-data-source";
import type { Transport } from "@river-dash/global-data-source/network_stream";
import { TopicOpenMode } from "@river-dash/global-data-source/literals";
import { EventTopicUpdate, type TopicRead, type TopicRW } from "@river-dash/global-data-source/topic";
import { ADT, Enum, Group, I64, Message, U32, U64, type Any, type DataTypes_t } from "@river-dash/global-data-source/types";
import { Temporal } from "temporal-polyfill";
import { OperatorEventLog } from "./OperatorEventLog";
import { TopicUIController } from "./UIController";
import { auditModeEntryPreconditions } from "./modeRules";
import { TOPICS, OPERATING_MODES, VALVES, type OperatingMode, type TopicName, type TopicReader, type TopicWriter, type TopicValues, type ValveState, type ValveStates } from "./topics";
import { GDT_STAND_TOPICS, GDT_VALVE_COMMANDS, GDT_VALVE_REPORTS } from "./gdtStandTopicNames";

function enumForMode(mode: OperatingMode): Enum {
	const value = new Enum();
	OPERATING_MODES.forEach((item, index) => value.associate(index, item, undefined, undefined));
	value.set_active(OPERATING_MODES.indexOf(mode))._unsafeUnwrap();
	return value;
}

function field(value: unknown, key: string): unknown {
	return value !== null && typeof value === "object" ? (value as Record<string, unknown>)[key] : undefined;
}

function modeFromWire(value: unknown): OperatingMode | null {
	const variant = field(value, "variant");
	return typeof variant === "number" && Number.isInteger(variant)
		? OPERATING_MODES[variant] ?? null
		: null;
}

function valveState(value: unknown): ValveState {
	if (value instanceof Enum) {
		switch (value.get_active()?.discriminant) {
			case 0: return "OPEN";
			case 1: return "CLOSED";
			default: return "UNKNOWN";
		}
	}
	switch (field(value, "variant")) {
		case 0: return "OPEN";
		case 1: return "CLOSED";
		default: return "UNKNOWN";
	}
}

function wireResponse(value: unknown): TopicValues[typeof TOPICS.commandResponse] | undefined {
	const items = value instanceof Group ? value.map((entry) => entry.value) : value;
	if (!Array.isArray(items) || items.length !== 3) return undefined;
	const primitive = (item: unknown) => {
		if (item !== null && typeof item === "object" && "get" in item && typeof item.get === "function") return item.get();
		return item;
	};
	const idValue = primitive(items[0]);
	const codeValue = primitive(items[1]);
	const messageValue = primitive(items[2]);
	const id = typeof idValue === "string" ? idValue : field(idValue, "str");
	const code = typeof codeValue === "number" ? codeValue : field(codeValue, "int");
	const message = typeof messageValue === "string" ? messageValue : field(messageValue, "str");
	if (typeof id !== "string" || id.length === 0 || typeof code !== "number" || typeof message !== "string") return undefined;
	return { id, accepted: code === 200, message };
}

function currentTopicData(table: GlobalDataTable<Transport>, name: string): unknown {
	const remote = table.get_remote_topic(name);
	if (remote?.sample) return remote.sample.data;
	const local = table.get_topic(name, TopicOpenMode.Read);
	if (local.isErr()) return undefined;
	return local._unsafeUnwrap().read_data();
}

function readOperatorMode(table: GlobalDataTable<Transport>): OperatingMode | null {
	const data = currentTopicData(table, GDT_STAND_TOPICS.operatorMode);
	if (data instanceof Enum) return OPERATING_MODES[data.get_active()?.discriminant ?? -1] ?? null;
	return modeFromWire(data);
}

function readValves(table: GlobalDataTable<Transport>): ValveStates | null {
	let allReported = true;
	const states = Object.fromEntries(VALVES.map(({ id }) => {
		const data = currentTopicData(table, GDT_VALVE_REPORTS[id]);
		if (data === undefined) allReported = false;
		return [id, valveState(data)];
	})) as ValveStates;
	return allReported ? states : null;
}

function readCommandResponse(table: GlobalDataTable<Transport>) {
	return wireResponse(currentTopicData(table, GDT_STAND_TOPICS.commandResponse));
}

function makeCommand(id: string, variant: number, payload: Any, payloadType: DataTypes_t): Group {
	const command = new ADT();
	command.associate(variant, `Command${variant}`, payload, payloadType);
	command.set_active(variant)._unsafeUnwrap();
	return new Group()
		.add_value(new Message(id), "id", Message.TYPE)
		.add_value(command, "command", ADT.TYPE);
}

function modeWriter(table: GlobalDataTable<Transport>): TopicRW<Any> {
	if (!table.get_all_topics().has(GDT_STAND_TOPICS.operatorMode)) {
		const safe = enumForMode("SAFE");
		return table.initialize_topic(
			GDT_STAND_TOPICS.operatorMode,
			TopicOpenMode.ReadWriteMany,
			Enum.TYPE,
			safe,
			Temporal.Now.instant(),
			TopicOpenMode.ReadWriteMany,
		) as TopicRW<Any>;
	}
	const result = table.get_topic(GDT_STAND_TOPICS.operatorMode, TopicOpenMode.ReadWriteMany);
	if (result.isErr()) throw new Error("Operator mode topic is waiting for its initial value.");
	return result._unsafeUnwrap();
}

/** Connect the shared mode controls to the backend's current GDT wire topics. */
export function createGdtStandController(table: GlobalDataTable<Transport>, events: OperatorEventLog, provider: "live" | "demo" = "live"): TopicUIController {
	if (!table.get_all_topics().has(GDT_STAND_TOPICS.operatorMode)) modeWriter(table);
	const modeRead = table.get_topic(GDT_STAND_TOPICS.operatorMode, TopicOpenMode.Read);
	const modeHandle: TopicRead<Any> | undefined = modeRead.isOk() ? modeRead._unsafeUnwrap() : undefined;
	let nextId = 1;
	let commandWriter: TopicRW<Any> | undefined;
	const sendLiveCommand = (id: string, variant: number, payload: Any, payloadType: DataTypes_t) => {
		if (!commandWriter) {
			const writer = table.get_topic(GDT_STAND_TOPICS.command, TopicOpenMode.ReadWrite);
			if (writer.isErr()) throw new Error("Live command topic is not ready. Wait for the backend Ping sample and try again.");
			commandWriter = writer._unsafeUnwrap();
		}
		commandWriter.write_data(makeCommand(id, variant, payload, payloadType));
	};
	const reader: TopicReader = {
		read<T extends TopicName>(topic: T): TopicValues[T] | undefined {
			if (topic === TOPICS.reportedMode) return readOperatorMode(table) as TopicValues[T] | null as TopicValues[T];
			if (topic === TOPICS.valveStates) return readValves(table) as TopicValues[T] | null as TopicValues[T];
			if (topic === TOPICS.commandResponse) return readCommandResponse(table) as TopicValues[T];
			return undefined;
		},
		subscribe<T extends TopicName>(topic: T, callback: (value: TopicValues[T] | undefined) => void) {
			let previous: string | undefined;
			let first = true;
			const refresh = () => {
				const value = reader.read(topic);
				let serialized: string;
				try { serialized = JSON.stringify(value) ?? "undefined"; }
				catch { serialized = String(value); }
				if (!first && serialized === previous) return;
				first = false;
				previous = serialized;
				callback(value);
			};
			table.addEventListener(REMOTE_TOPIC_CHANGED, refresh);
			const names = topic === TOPICS.reportedMode
				? [GDT_STAND_TOPICS.operatorMode]
				: topic === TOPICS.valveStates
					? Object.values(GDT_VALVE_REPORTS)
					: topic === TOPICS.commandResponse
						? [GDT_STAND_TOPICS.commandResponse]
						: [];
			const localHandles = names.flatMap((name) => {
				const result = table.get_topic(name, TopicOpenMode.Read);
				return result.isOk() ? [result._unsafeUnwrap()] : [];
			});
			for (const handle of localHandles) handle.addEventListener(EventTopicUpdate.TYPE, refresh);
			refresh();
			return () => {
				table.removeEventListener(REMOTE_TOPIC_CHANGED, refresh);
				for (const handle of localHandles) handle.removeEventListener(EventTopicUpdate.TYPE, refresh);
			};
		},
	};
	const writer: TopicWriter = {
		publish<T extends TopicName>(topic: T, value: TopicValues[T]) {
			if (topic === TOPICS.requestedMode) {
				const request = value as TopicValues[typeof TOPICS.requestedMode];
				modeWriter(table).write_data(enumForMode(request.mode));
				if (request.mode === "SAFE") sendLiveCommand(request.id, 0, U32.from(0)._unsafeUnwrap(), U32.TYPE);
				return;
			}
			if (topic === TOPICS.valveRequest) {
				const request = value as TopicValues[typeof TOPICS.valveRequest];
				const payload = new Enum();
				payload.associate(0, "Open", undefined, undefined);
				payload.associate(1, "Closed", undefined, undefined);
				payload.associate(2, "Unknown", undefined, undefined);
				payload.set_active(request.target === "OPEN" ? 0 : 1)._unsafeUnwrap();
				sendLiveCommand(request.id, GDT_VALVE_COMMANDS[request.valve], payload, Enum.TYPE);
				return;
			}
			if (topic === TOPICS.fireRequest) {
				const request = value as TopicValues[typeof TOPICS.fireRequest];
				const timing = new Group()
					.add_value(U64.from(BigInt(request.burn_time_micros))._unsafeUnwrap(), "burn_time_micros", U64.TYPE)
					.add_value(I64.from(BigInt(request.ignition_offset_micros))._unsafeUnwrap(), "ignition_offset_micros", I64.TYPE)
					.add_value(I64.from(BigInt(request.propellants_offset_micros))._unsafeUnwrap(), "propellants_offset_micros", I64.TYPE);
				sendLiveCommand(request.id, 1, timing, Group.TYPE);
			}
		},
	};
	const controller = new TopicUIController(reader, writer, events, provider, () => `${provider}-${nextId++}`, true);
	let lastAudit: string | undefined;
	const audit = () => {
		const mode = readOperatorMode(table);
		const valves = readValves(table);
		if (!mode || !valves) return;
		const reasons = auditModeEntryPreconditions(mode, valves);
		const key = JSON.stringify([mode, reasons]);
		if (key === lastAudit) return;
		lastAudit = key;
		if (reasons.length > 0) {
			events.record("SYSTEM", `Current mode ${mode} has unmet valve entry conditions: ${reasons.join("; ")}`, "warning");
		}
	};
	table.addEventListener(REMOTE_TOPIC_CHANGED, audit);
	modeHandle?.addEventListener(EventTopicUpdate.TYPE, audit);
	const localValveHandles = Object.values(GDT_VALVE_REPORTS).flatMap((name) => {
		const result = table.get_topic(name, TopicOpenMode.Read);
		return result.isOk() ? [result._unsafeUnwrap()] : [];
	});
	for (const handle of localValveHandles) handle.addEventListener(EventTopicUpdate.TYPE, audit);
	audit();
	controller.addDisposeHandler(() => {
		table.removeEventListener(REMOTE_TOPIC_CHANGED, audit);
		modeHandle?.removeEventListener(EventTopicUpdate.TYPE, audit);
		for (const handle of localValveHandles) handle.removeEventListener(EventTopicUpdate.TYPE, audit);
	});
	return controller;
}
