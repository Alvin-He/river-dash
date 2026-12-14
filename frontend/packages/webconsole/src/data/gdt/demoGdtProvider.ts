import type {
	GlobalDataTable,
	RemoteTopicState,
} from "@river-dash/global-data-source";
import type { Transport } from "@river-dash/global-data-source/network_stream";
import {
	TopicOpenMode,
	DataTypes,
} from "@river-dash/global-data-source/literals";
import {
	EventTopicUpdate,
	TopicRead,
} from "@river-dash/global-data-source/topic";
import {
	ADT,
	Enum,
	F32,
	Group,
	I64,
	Message,
	U32,
	U64,
} from "@river-dash/global-data-source/types";
import { Temporal } from "temporal-polyfill";
import { DATA_ORIGIN, SOURCE_CLOCK } from "../telemetry/types";
import {
	NILE_COMMAND_TOPIC,
	NILE_COMMAND_RESPONSE_TOPIC,
} from "../../config/nileTopics";
import { createGdtDataSource } from "./gdtDataSource";
import {
	GDT_STAND_TOPICS,
	GDT_VALVE_REPORTS,
} from "../../controller/gdtStandTopicNames";
import {
	OPERATING_MODE,
	VALVE_REPORT_NAME,
	type ValveReportName_t,
} from "../../controller/topics";
import {
	GDT_COMMAND_NAME,
	GDT_COMMAND_VARIANT,
	GDT_VALVE_COMMAND_VARIANT,
	GDT_VALVE_TARGET_VARIANT,
} from "../../controller/gdtStandTopicNames";

/** Stable demo sequence seed. Change explicitly when a different demo is desired. */
export const DEMO_TELEMETRY_SEED = 238271;
export const DEMO_TELEMETRY_PERIOD_MS = 500;

const FEEDS = [
	{
		name: "Demo/ChamberPressure",
		label: "Chamber Pressure",
		base: 1.2,
		range: 0.08,
	},
	{ name: "Demo/FuelPressure", label: "Fuel Pressure", base: 2.4, range: 0.12 },
	{
		name: "Demo/OxidizerPressure",
		label: "Oxidizer Pressure",
		base: 2.1,
		range: 0.1,
	},
	{ name: "Demo/Temperature", label: "Temperature", base: 293, range: 1.5 },
] as const;

/** Handles seeded random. */
function seededRandom(seed: number): () => number {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) | 0;
		let value = Math.imul(state ^ (state >>> 15), 1 | state);
		value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
		return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
	};
}

/** Handles mode value. */
function modeValue(mode: string): Enum {
	const value = new Enum();
	const operatingModes = Object.values(OPERATING_MODE);
	operatingModes.forEach((item, index) =>
		value.associate(index, item, undefined, undefined),
	);
	value
		.set_active(operatingModes.indexOf(mode as (typeof operatingModes)[number]))
		._unsafeUnwrap();
	return value;
}

/** Handles valve value. */
function valveValue(state: ValveReportName_t): Enum {
	const value = new Enum();
	value.associate(
		GDT_VALVE_TARGET_VARIANT.Open,
		VALVE_REPORT_NAME.Open,
		undefined,
		undefined,
	);
	value.associate(
		GDT_VALVE_TARGET_VARIANT.Closed,
		VALVE_REPORT_NAME.Closed,
		undefined,
		undefined,
	);
	value.associate(
		GDT_VALVE_TARGET_VARIANT.Unknown,
		VALVE_REPORT_NAME.Unknown,
		undefined,
		undefined,
	);
	value
		.set_active(
			state === VALVE_REPORT_NAME.Open
				? GDT_VALVE_TARGET_VARIANT.Open
				: state === VALVE_REPORT_NAME.Closed
					? GDT_VALVE_TARGET_VARIANT.Closed
					: GDT_VALVE_TARGET_VARIANT.Unknown,
		)
		._unsafeUnwrap();
	return value;
}

/** Handles demo command seed. */
function demoCommandSeed(): Group {
	const valve = valveValue(VALVE_REPORT_NAME.Unknown);
	const fire = new Group()
		.add_value(U64.from(1n)._unsafeUnwrap(), "burn_time_micros", DataTypes.U64)
		.add_value(
			I64.from(0n)._unsafeUnwrap(),
			"ignition_offset_micros",
			DataTypes.I64,
		)
		.add_value(
			I64.from(0n)._unsafeUnwrap(),
			"propellants_offset_micros",
			DataTypes.I64,
		);
	const command = new ADT();
	command.associate(
		GDT_COMMAND_VARIANT.Safe,
		GDT_COMMAND_NAME.Safe,
		U32.from(0)._unsafeUnwrap(),
		DataTypes.U32,
	);
	command.associate(
		GDT_COMMAND_VARIANT.Fire,
		GDT_COMMAND_NAME.Fire,
		fire,
		DataTypes.Group,
	);
	command.associate(
		GDT_VALVE_COMMAND_VARIANT.FP,
		"Valve_Fuel_Pressure",
		valve,
		DataTypes.Enum,
	);
	command.associate(
		GDT_VALVE_COMMAND_VARIANT.FR,
		"Valve_Fuel_Run",
		valve,
		DataTypes.Enum,
	);
	command.associate(
		GDT_VALVE_COMMAND_VARIANT.FV,
		"Valve_Fuel_Vent",
		valve,
		DataTypes.Enum,
	);
	command.associate(
		GDT_VALVE_COMMAND_VARIANT.OF,
		"Valve_Ox_Fill",
		valve,
		DataTypes.Enum,
	);
	command.associate(
		GDT_VALVE_COMMAND_VARIANT.OP,
		"Valve_Ox_Pressure",
		valve,
		DataTypes.Enum,
	);
	command.associate(
		GDT_VALVE_COMMAND_VARIANT.OR,
		"Valve_Ox_Run",
		valve,
		DataTypes.Enum,
	);
	command.associate(
		GDT_VALVE_COMMAND_VARIANT.OV,
		"Valve_Ox_Vent",
		valve,
		DataTypes.Enum,
	);
	command.associate(
		GDT_COMMAND_VARIANT.Ping,
		GDT_COMMAND_NAME.Ping,
		new Message("seed"),
		DataTypes.Message,
	);
	command.set_active(GDT_COMMAND_VARIANT.Ping)._unsafeUnwrap();
	return new Group()
		.add_value(new Message(""), "id", DataTypes.Message)
		.add_value(command, "command", DataTypes.ADT);
}

/** Creates demo stand topics. */
function initializeDemoStandTopics(table: GlobalDataTable<Transport>): void {
	const now = Temporal.Now.instant();
	if (!table.get_all_topics().has(GDT_STAND_TOPICS.operatorMode)) {
		table.initialize_topic(
			GDT_STAND_TOPICS.operatorMode,
			TopicOpenMode.ReadWriteMany,
			DataTypes.Enum,
			modeValue(OPERATING_MODE.Safe),
			now,
		);
	}
	if (!table.get_all_topics().has(NILE_COMMAND_TOPIC)) {
		table.initialize_topic(
			NILE_COMMAND_TOPIC,
			TopicOpenMode.ReadWriteMany,
			DataTypes.Group,
			demoCommandSeed(),
			now,
		);
	}
	if (!table.get_all_topics().has(NILE_COMMAND_RESPONSE_TOPIC)) {
		const response = new Group()
			.add_value(new Message(""), "id", DataTypes.Message)
			.add_value(U32.from(200)._unsafeUnwrap(), "status_code", DataTypes.U32)
			.add_value(new Message("Demo ready"), "message", DataTypes.Message);
		table.initialize_topic(
			NILE_COMMAND_RESPONSE_TOPIC,
			TopicOpenMode.ReadWriteMany,
			DataTypes.Group,
			response,
			now,
		);
	}
	for (const name of Object.values(GDT_VALVE_REPORTS)) {
		if (!table.get_all_topics().has(name)) {
			table.initialize_topic(
				name,
				TopicOpenMode.ReadWriteMany,
				DataTypes.Enum,
				valveValue("Unknown"),
				now,
			);
		}
	}
}

/**
 * Demo telemetry is ordinary local GDT data. Its values come from a seeded
 * sequence, so a given seed produces the same progression on every run.
 */
export function createDemoGdtProvider(table: GlobalDataTable<Transport>) {
	initializeDemoStandTopics(table);
	const random = seededRandom(DEMO_TELEMETRY_SEED);
	const writers = FEEDS.map((feed) => {
		const existing = table.get_topic(feed.name, TopicOpenMode.ReadWriteMany);
		if (existing.isOk()) return existing._unsafeUnwrap();
		const initial = F32.from(feed.base)._unsafeUnwrap();
		return table.initialize_topic(
			feed.name,
			TopicOpenMode.ReadWriteMany,
			DataTypes.F32,
			initial,
			Temporal.Instant.fromEpochMilliseconds(Date.now()),
			TopicOpenMode.Read,
		);
	});
	const readers = FEEDS.map(
		(feed) =>
			table
				.get_topic(feed.name, TopicOpenMode.Read)
				._unsafeUnwrap() as TopicRead<F32>,
	);
	const topicStates: Array<RemoteTopicState | undefined> = readers.map(
		(topic, index) => {
			const feed = FEEDS[index];
			const info = table.get_all_topics().get(feed.name);
			if (!info) return undefined;
			const value = topic.read_data();
			const timestamp = topic.get_last_update_time();
			return {
				info,
				sample: {
					data: value.network_serialize_update(),
					sourceTimestampMs: timestamp.epochMilliseconds,
					sourceTimestampNs: timestamp.epochNanoseconds.toString(),
					receivedAtMs: Date.now(),
				},
			};
		},
	);
	/** update topic state. */
	/** Update topic state. */
	const updateTopicState = (index: number) => {
		const feed = FEEDS[index];
		const info = table.get_all_topics().get(feed.name);
		if (!info) return;
		const topic = readers[index];
		const value = topic.read_data();
		const timestamp = topic.get_last_update_time();
		topicStates[index] = {
			info,
			sample: {
				data: value.network_serialize_update(),
				sourceTimestampMs: timestamp.epochMilliseconds,
				sourceTimestampNs: timestamp.epochNanoseconds.toString(),
				receivedAtMs: Date.now(),
			},
		};
	};

	const reader = {
		/** Returns topics. */
		getTopics: (): readonly RemoteTopicState[] =>
			topicStates.flatMap((topic) => (topic ? [topic] : [])),
		/** Handles subscribe. */
		subscribe: (onChange: () => void) => {
			const handlers = readers.map((topic, index) => {
				/** Handles handler. */
				const handler = () => {
					updateTopicState(index);
					onChange();
				};
				topic.addEventListener(EventTopicUpdate.TYPE, handler);
				return () => topic.removeEventListener(EventTopicUpdate.TYPE, handler);
			});
			return () => {
				handlers.forEach((unsubscribe) => unsubscribe());
			};
		},
	};
	const dataSource = createGdtDataSource(
		reader,
		SOURCE_CLOCK.Unix,
		new Map(),
		DATA_ORIGIN.Demo,
	);
	const timer = globalThis.setInterval(() => {
		for (const [index, feed] of FEEDS.entries()) {
			const value = F32.from(
				feed.base + (random() * 2 - 1) * feed.range,
			)._unsafeUnwrap();
			writers[index].write_data(value);
		}
	}, DEMO_TELEMETRY_PERIOD_MS);

	return {
		table,
		dataSource,
		/** Releases resources owned by this object. */
		dispose() {
			globalThis.clearInterval(timer);
		},
	};
}
