import type { GlobalDataTable } from "@river-dash/global-data-source";
import type { Transport } from "@river-dash/global-data-source/network_stream";
import type { Topic } from "@river-dash/global-data-source/topic/topic";
import {
	ADT,
	Enum,
	F32,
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
	NILE_VALVE_REPORT_TOPICS,
} from "../../protocol/nileTopics";
import {
	DEMO_TELEMETRY_PERIOD_MS,
	DEMO_TELEMETRY_SEED,
} from "../../config/demoStand";
import { publishTopic } from "./topicAccess";
import {
	GDT_STAND_TOPICS,
	GDT_VALVE_REPORTS,
} from "../../protocol/gdtStandTopics";
import {
	OPERATING_MODE,
	VALVE_REPORT_NAME,
	type ValveReportName_t,
} from "../../protocol/gdtStandValues";
import {
	GDT_COMMAND_NAME,
	GDT_COMMAND_VARIANT,
	GDT_VALVE_COMMAND_VARIANT,
	GDT_VALVE_TARGET_VARIANT,
} from "../../protocol/gdtStandTopics";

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
	operatingModes.forEach((item, index) => value.associate(index, item));
	value
		.set_active(operatingModes.indexOf(mode as (typeof operatingModes)[number]))
		._unsafeUnwrap();
	return value;
}

/** Handles valve value. */
function valveValue(state: ValveReportName_t): Enum {
	const value = new Enum();
	value.associate(GDT_VALVE_TARGET_VARIANT.Open, VALVE_REPORT_NAME.Open);
	value.associate(GDT_VALVE_TARGET_VARIANT.Closed, VALVE_REPORT_NAME.Closed);
	value.associate(GDT_VALVE_TARGET_VARIANT.Unknown, VALVE_REPORT_NAME.Unknown);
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
		.add_value(U64.from(1n)._unsafeUnwrap(), "burn_time_micros")
		.add_value(I64.from(0n)._unsafeUnwrap(), "ignition_offset_micros")
		.add_value(I64.from(0n)._unsafeUnwrap(), "propellants_offset_micros");
	const command = new ADT();
	command.associate(
		GDT_COMMAND_VARIANT.Safe,
		GDT_COMMAND_NAME.Safe,
		U32.from(0)._unsafeUnwrap(),
	);
	command.associate(GDT_COMMAND_VARIANT.Fire, GDT_COMMAND_NAME.Fire, fire);
	command.associate(
		GDT_VALVE_COMMAND_VARIANT.FP,
		NILE_VALVE_REPORT_TOPICS.FP,
		valve,
	);
	command.associate(
		GDT_VALVE_COMMAND_VARIANT.FR,
		NILE_VALVE_REPORT_TOPICS.FR,
		valve,
	);
	command.associate(
		GDT_VALVE_COMMAND_VARIANT.FV,
		NILE_VALVE_REPORT_TOPICS.FV,
		valve,
	);
	command.associate(
		GDT_VALVE_COMMAND_VARIANT.OF,
		NILE_VALVE_REPORT_TOPICS.OF,
		valve,
	);
	command.associate(
		GDT_VALVE_COMMAND_VARIANT.OP,
		NILE_VALVE_REPORT_TOPICS.OP,
		valve,
	);
	command.associate(
		GDT_VALVE_COMMAND_VARIANT.OR,
		NILE_VALVE_REPORT_TOPICS.OR,
		valve,
	);
	command.associate(
		GDT_VALVE_COMMAND_VARIANT.OV,
		NILE_VALVE_REPORT_TOPICS.OV,
		valve,
	);
	command.associate(
		GDT_COMMAND_VARIANT.Ping,
		GDT_COMMAND_NAME.Ping,
		new Message("seed"),
	);
	command.set_active(GDT_COMMAND_VARIANT.Ping)._unsafeUnwrap();
	return new Group()
		.add_value(new Message(""), "id")
		.add_value(command, "command");
}

/** Creates demo stand topics. */
function initializeDemoStandTopics(table: GlobalDataTable<Transport>): void {
	const now = Temporal.Now.instant();
	const ensureTopic = (name: string, value: Any) => {
		if (table.get_topic(name).isErr())
			table.create_topic(name, true, value, now);
	};
	ensureTopic(GDT_STAND_TOPICS.operatorMode, modeValue(OPERATING_MODE.Safe));
	ensureTopic(NILE_COMMAND_TOPIC, demoCommandSeed());
	if (table.get_topic(NILE_COMMAND_RESPONSE_TOPIC).isErr()) {
		const response = new Group()
			.add_value(new Message(""), "id")
			.add_value(U32.from(200)._unsafeUnwrap(), "status_code")
			.add_value(new Message("Demo ready"), "message");
		table.create_topic(NILE_COMMAND_RESPONSE_TOPIC, true, response, now);
	}
	for (const name of Object.values(GDT_VALVE_REPORTS)) {
		ensureTopic(name, valveValue("Unknown"));
	}
}

/**
 * Demo telemetry is ordinary local GDT data. Its values come from a seeded
 * sequence, so a given seed produces the same progression on every run.
 */
export function createDemoGdtProvider(table: GlobalDataTable<Transport>) {
	initializeDemoStandTopics(table);
	const random = seededRandom(DEMO_TELEMETRY_SEED);
	const writers: Topic[] = FEEDS.map((feed) => {
		let existing = table.get_topic(feed.name);
		if (existing.isErr()) {
			table.create_topic(
				feed.name,
				true,
				F32.from(feed.base)._unsafeUnwrap(),
				Temporal.Instant.fromEpochMilliseconds(Date.now()),
			);
			existing = table.get_topic(feed.name);
		}
		return existing._unsafeUnwrap();
	});
	const timer = globalThis.setInterval(() => {
		for (const [index, feed] of FEEDS.entries()) {
			const value = F32.from(
				feed.base + (random() * 2 - 1) * feed.range,
			)._unsafeUnwrap();
			publishTopic(writers[index]!, value);
		}
	}, DEMO_TELEMETRY_PERIOD_MS);

	return {
		table,
		/** Releases resources owned by this object. */
		dispose() {
			globalThis.clearInterval(timer);
		},
	};
}
