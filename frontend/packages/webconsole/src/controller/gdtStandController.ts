import { type GlobalDataTable } from "@river-dash/global-data-source";
import type { Transport } from "@river-dash/global-data-source/network_stream";
import {
	EventTopicUpdate,
	type Topic,
} from "@river-dash/global-data-source/topic/topic";
import {
	ADT,
	Enum,
	Group,
	I64,
	Message,
	U32,
	U64,
	type Any,
} from "@river-dash/global-data-source/types/types";
import { Temporal } from "temporal-polyfill";
import {
	NILE_COMMAND_TOPIC,
	NILE_COMMAND_RESPONSE_TOPIC,
} from "../protocol/nileTopics";
import {
	DASHBOARD_PROVIDER_KIND,
	type DashboardProviderKind_t,
} from "../contracts/dashboardProvider";
import type { OperatorEventWriter } from "../contracts/operatorEvents";
import { TopicUIController } from "./UIController";
import { auditModeEntryPreconditions } from "./modeRules";
import {
	TOPICS,
	OPERATING_MODE,
	VALVES,
	VALVE_REPORT_NAME,
	VALVE_STATE,
	VALVE_TARGET,
	type OperatingMode_t,
	type TopicName_t,
	type TopicReader,
	type TopicWriter,
	type TopicValues,
	type ValveState_t,
	type ValveStates,
} from "./topics";
import {
	GDT_COMMAND_NAME,
	GDT_STAND_TOPICS,
	GDT_VALVE_REPORTS,
} from "../protocol/gdtStandTopics";
import { EVENT_KIND, EVENT_SEVERITY } from "../config/eventEnums";
import {
	commandDeclaration,
	uniqueVariant,
	ambiguousPressureCommand,
} from "../protocol/commandMessages";
import { parseCommandResponse } from "../protocol/commandMessages";
import { parseConnectionReport } from "../protocol/connectionReports";
import { publishTopic } from "../data/gdt/topicAccess";
import {
	STREAM_ALIVE_TOPIC,
	COMMAND_ALIVE_TOPIC,
} from "../protocol/nileTopics";

/** Handles enum for mode. */
function enumForMode(mode: OperatingMode_t, declaration?: Any): Enum {
	const value = new Enum();
	if (declaration === undefined) {
		Object.values(OPERATING_MODE).forEach((item, index) =>
			value.associate(index, item),
		);
	} else if (declaration instanceof Enum) {
		for (const entry of declaration.get_variants())
			value.associate(entry.discriminant, entry.name);
	} else throw new Error("Incompatible operator mode declaration");
	const variant = uniqueVariant(value, mode);
	if (!variant) throw new Error("Operator mode is unavailable or ambiguous");
	value.set_active(variant.discriminant)._unsafeUnwrap();
	return value;
}

/** Handles field. */
function field(value: unknown, key: string): unknown {
	return value !== null && typeof value === "object"
		? (value as Record<string, unknown>)[key]
		: undefined;
}

/** Handles declared enum name. */
function declaredEnumName(
	value: unknown,
	declaration: unknown,
): string | undefined {
	if (value instanceof Enum) return value.get_active()?.name;
	const variant = field(value, "variant");
	return declaration instanceof Enum && typeof variant === "number"
		? declaration.get_variant(variant)?.name
		: undefined;
}

/** Handles valve state. */
function valveState(value: unknown, declaration: unknown): ValveState_t {
	switch (declaredEnumName(value, declaration)) {
		case VALVE_REPORT_NAME.Open:
			return VALVE_STATE.Open;
		case VALVE_REPORT_NAME.Closed:
			return VALVE_STATE.Closed;
		default:
			return VALVE_STATE.Unknown;
	}
}

/** Handles wire response. */
function wireResponse(
	value: unknown,
): TopicValues[typeof TOPICS.commandResponse] | undefined {
	const response = parseCommandResponse(
		value instanceof Group ? value.network_serialize_update() : value,
	);
	return (
		response && {
			id: response.id,
			accepted: response.accepted,
			message: response.message,
		}
	);
}

/** Handles current topic data. */
function currentTopicData(
	table: GlobalDataTable<Transport>,
	name: string,
): unknown {
	const result = table.get_topic(name);
	if (result.isErr() || !result.value.get_last_update_time()) return undefined;
	return result.value.get_data_reference();
}

/** Handles live connections reported. */
function liveConnectionsReported(table: GlobalDataTable<Transport>): boolean {
	return [STREAM_ALIVE_TOPIC, COMMAND_ALIVE_TOPIC].every(
		(name) => parseConnectionReport(currentTopicData(table, name)) === true,
	);
}

/** Reads operator mode. */
function readOperatorMode(
	table: GlobalDataTable<Transport>,
	demo: boolean,
): OperatingMode_t | null {
	// The operator mode is console-owned; it cannot make ordinary controls
	// available when live connection or valve reports are missing.
	if (!demo && !readValves(table, false)) return null;
	const data = currentTopicData(table, GDT_STAND_TOPICS.operatorMode);
	const name = declaredEnumName(data, data);
	return Object.values(OPERATING_MODE).find((mode) => mode === name) ?? null;
}

/** Reads valves. */
function readValves(
	table: GlobalDataTable<Transport>,
	demo: boolean,
): ValveStates | null {
	if (!demo && !liveConnectionsReported(table)) return null;
	let allReported = true;
	const states = Object.fromEntries(
		VALVES.map(({ id }) => {
			const name = GDT_VALVE_REPORTS[id];
			const data = currentTopicData(table, name);
			const compatible = data instanceof Enum;
			if (data === undefined || !compatible) allReported = false;
			return [id, valveState(data, data)];
		}),
	) as ValveStates;
	return allReported ? states : null;
}

/** Reads command response. */
function readCommandResponse(table: GlobalDataTable<Transport>) {
	const response = currentTopicData(table, NILE_COMMAND_RESPONSE_TOPIC);
	return response instanceof Group ? wireResponse(response) : undefined;
}

/** Creates command. */
function makeCommand(
	id: string,
	variant: number,
	payload: Any,
	declaration: ADT,
): Group {
	const command = new ADT();
	for (const entry of declaration.get_variants())
		command.associate(
			entry.discriminant,
			entry.name,
			entry.discriminant === variant ? payload : entry.value,
		);
	command.set_active(variant)._unsafeUnwrap();
	return new Group()
		.add_value(new Message(id), "id")
		.add_value(command, "command");
}

/** Handles mode writer. */
function modeWriter(table: GlobalDataTable<Transport>): Topic {
	if (table.get_topic(GDT_STAND_TOPICS.operatorMode).isErr()) {
		const safe = enumForMode(OPERATING_MODE.Safe);
		table.create_topic(
			GDT_STAND_TOPICS.operatorMode,
			true,
			safe,
			Temporal.Now.instant(),
		);
	}
	const result = table.get_topic(GDT_STAND_TOPICS.operatorMode);
	if (result.isErr())
		throw new Error("Operator mode topic is waiting for its initial value.");
	return result.value;
}

/** Connect the shared mode controls to the backend's current GDT wire topics. */
export function createGdtStandController(
	table: GlobalDataTable<Transport>,
	events: OperatorEventWriter,
	provider: DashboardProviderKind_t = DASHBOARD_PROVIDER_KIND.Live,
): TopicUIController {
	const modeHandle = modeWriter(table);
	let nextId = 1;
	let commandWriter: Topic | undefined;
	let commandDeclarationValue: Any | undefined;
	const demo = provider === DASHBOARD_PROVIDER_KIND.Demo;
	// A random session prefix avoids collisions with retained or concurrent requests.
	const sessionId = demo
		? "demo"
		: `live-${Array.from(crypto.getRandomValues(new Uint32Array(4)), (part) => part.toString(16).padStart(8, "0")).join("")}`;
	/** send command. */
	/** Send command. */
	const sendCommand = (
		id: string,
		name: string,
		makePayload: (declaration: Any) => Any,
	) => {
		const commandTopic = table.get_topic(NILE_COMMAND_TOPIC);
		const declaration = commandTopic.isOk()
			? commandTopic.value.get_data_reference()
			: undefined;
		const command = commandDeclaration(declaration);
		const variant = command && uniqueVariant(command, name);
		if (!command || !variant || ambiguousPressureCommand(command, name))
			throw new Error(`Command ${name} is unavailable or ambiguous`);
		const message = makeCommand(
			id,
			variant.discriminant,
			makePayload(variant.value),
			command,
		);
		if (!commandWriter || commandDeclarationValue !== declaration) {
			const writer = table.get_topic(NILE_COMMAND_TOPIC);
			if (writer.isErr()) throw new Error("Demo command topic is not ready");
			commandWriter = writer.value;
			commandDeclarationValue = declaration;
		}
		publishTopic(commandWriter, message);
	};

	const reader: TopicReader = {
		/** Handles read. */
		read<T extends TopicName_t>(topic: T): TopicValues[T] | undefined {
			if (topic === TOPICS.reportedMode)
				return readOperatorMode(table, demo) as
					TopicValues[T] | null as TopicValues[T];
			if (topic === TOPICS.valveStates)
				return readValves(table, demo) as
					TopicValues[T] | null as TopicValues[T];
			if (topic === TOPICS.commandResponse)
				return readCommandResponse(table) as TopicValues[T];
			return undefined;
		},
		/** Handles subscribe. */
		subscribe<T extends TopicName_t>(
			topic: T,
			callback: (value: TopicValues[T] | undefined) => void,
		) {
			let previous: string | undefined;
			let first = true;
			/** Refreshes the current data. */
			/** Handles refresh. */
			const refresh = () => {
				const value = reader.read(topic);
				let serialized: string;
				try {
					serialized = JSON.stringify(value) ?? "undefined";
				} catch {
					serialized = String(value);
				}
				if (!first && serialized === previous) return;
				first = false;
				previous = serialized;
				callback(value);
			};
			const names =
				topic === TOPICS.reportedMode
					? [GDT_STAND_TOPICS.operatorMode]
					: topic === TOPICS.valveStates
						? Object.values(GDT_VALVE_REPORTS)
						: topic === TOPICS.commandResponse
							? [NILE_COMMAND_RESPONSE_TOPIC]
							: [];
			const handles = names.flatMap((name) => {
				const result = table.get_topic(name);
				return result.isOk() ? [result.value] : [];
			});
			for (const handle of handles)
				handle.addEventListener(EventTopicUpdate.TYPE, refresh);
			const poll = globalThis.setInterval(refresh, 250);
			refresh();
			return () => {
				globalThis.clearInterval(poll);
				for (const handle of handles)
					handle.removeEventListener(EventTopicUpdate.TYPE, refresh);
			};
		},
	};
	const writer: TopicWriter = {
		/** Handles publish. */
		publish<T extends TopicName_t>(topic: T, value: TopicValues[T]) {
			if (topic === TOPICS.requestedMode) {
				const request = value as TopicValues[typeof TOPICS.requestedMode];
				const mode = enumForMode(request.mode, modeHandle.get_data_reference());
				if (!demo || request.mode !== OPERATING_MODE.Safe)
					publishTopic(modeWriter(table), mode);
				if (request.mode === OPERATING_MODE.Safe)
					return sendCommand(
						request.id,
						GDT_COMMAND_NAME.Safe,
						(declaration) => {
							if (!(declaration instanceof U32))
								throw new Error("Incompatible Safe command declaration");
							return U32.from(0)._unsafeUnwrap();
						},
					);
				return;
			}
			if (topic === TOPICS.valveRequest) {
				const request = value as TopicValues[typeof TOPICS.valveRequest];
				return sendCommand(
					request.id,
					GDT_VALVE_REPORTS[request.valve],
					(declaration) => {
						if (!(declaration instanceof Enum))
							throw new Error("Incompatible valve command declaration");
						const action = uniqueVariant(
							declaration,
							request.target === VALVE_TARGET.Open
								? VALVE_REPORT_NAME.Open
								: VALVE_REPORT_NAME.Closed,
						);
						if (!action)
							throw new Error("Valve action is unavailable or ambiguous");
						const payload = new Enum();
						for (const entry of declaration.get_variants())
							payload.associate(entry.discriminant, entry.name);
						payload.set_active(action.discriminant)._unsafeUnwrap();
						return payload;
					},
				);
			}
			if (topic === TOPICS.fireRequest) {
				const request = value as TopicValues[typeof TOPICS.fireRequest];
				const timing = new Group()
					.add_value(
						U64.from(BigInt(request.burn_time_micros))._unsafeUnwrap(),
						"burn_time_micros",
					)
					.add_value(
						I64.from(BigInt(request.ignition_offset_micros))._unsafeUnwrap(),
						"ignition_offset_micros",
					)
					.add_value(
						I64.from(BigInt(request.propellants_offset_micros))._unsafeUnwrap(),
						"propellants_offset_micros",
					);
				return sendCommand(request.id, "Fire", (declaration) => {
					if (
						!(declaration instanceof Group) ||
						declaration.iter().length !== timing.iter().length ||
						!timing
							.iter()
							.every(
								(entry, index) =>
									entry.name === declaration.get_value_idx(index)?.name &&
									entry.value.TYPE ===
										declaration.get_value_idx(index)?.value.TYPE,
							)
					) {
						throw new Error("Incompatible Fire timing declaration");
					}
					return timing;
				});
			}
		},
	};
	const controller = new TopicUIController(
		reader,
		writer,
		events,
		provider,
		() => `${sessionId}-${nextId++}`,
		true,
	);
	let lastAudit: string | undefined;
	let wasConnected = !demo && liveConnectionsReported(table);
	/** Handles audit. */
	const audit = () => {
		const connected = !demo && liveConnectionsReported(table);
		if (wasConnected && !connected) controller.markOutstandingUncertain();
		wasConnected = connected;
		const mode = readOperatorMode(table, demo);
		const valves = readValves(table, demo);
		if (!mode || !valves) return;
		const reasons = auditModeEntryPreconditions(mode, valves);
		const key = JSON.stringify([mode, reasons]);
		if (key === lastAudit) return;
		lastAudit = key;
		if (reasons.length > 0) {
			events.record(
				EVENT_KIND.System,
				`Current mode ${mode} has unmet valve entry conditions: ${reasons.join("; ")}`,
				EVENT_SEVERITY.Warning,
			);
		}
	};
	const auditTopicNames = [
		GDT_STAND_TOPICS.operatorMode,
		...Object.values(GDT_VALVE_REPORTS),
		STREAM_ALIVE_TOPIC,
		COMMAND_ALIVE_TOPIC,
	];
	const auditHandles = auditTopicNames.flatMap((name) => {
		const result = table.get_topic(name);
		return result.isOk() ? [result.value] : [];
	});
	for (const handle of auditHandles)
		handle.addEventListener(EventTopicUpdate.TYPE, audit);
	const auditPoll = globalThis.setInterval(audit, 250);
	audit();
	controller.addDisposeHandler(() => {
		globalThis.clearInterval(auditPoll);
		for (const handle of auditHandles)
			handle.removeEventListener(EventTopicUpdate.TYPE, audit);
	});
	return controller;
}
