import assert from "node:assert/strict";
import { test } from "vitest";
import { Temporal } from "temporal-polyfill";
import { err, ok, type Result } from "neverthrow";
import { GlobalDataTable } from "@river-dash/global-data-source";
import {
	NetworkTopicStream,
	TransportNothing,
	type Transport,
} from "@river-dash/global-data-source/network_stream";
import {
	TopicOpenMode,
	DataTypes,
} from "@river-dash/global-data-source/literals";
import { Enum, Message } from "@river-dash/global-data-source/types";
import {
	NILE_COMMAND_TOPIC,
	NILE_COMMAND_RESPONSE_TOPIC,
} from "../../../protocol/nileTopics";
import { createGdtStandController } from "../../../controller/gdtStandController";
import {
	GDT_STAND_TOPICS,
	GDT_VALVE_REPORTS,
} from "../../../protocol/gdtStandTopics";
import { OperatorEventLog } from "../../../controller/OperatorEventLog";
import { OPERATING_MODE } from "../../../controller/topics";
import { GdtDemoStand } from "../../../controller/simulators/GdtDemoStand";
import { createDemoGdtProvider } from "../../gdt/demoGdtProvider";
import { createGdtPendingCommandSource } from "../pendingCommandSource";
import {
	requestStandConnection,
	validateStandAddress,
} from "../../connections/standConnectionRequests";
import { STREAM_ADDRESS_TOPIC } from "../../../protocol/nileTopics";
import {
	STREAM_ALIVE_TOPIC,
	COMMAND_ALIVE_TOPIC,
} from "../../../protocol/nileTopics";
import { isStandTelemetryTopic } from "../../gdt/nileTelemetryTopics";
import {
	getGdtTopicCatalog,
	subscribeToGdtTopic,
} from "@river-dash/global-data-source/topic_subscription";
import { createGdtBindingHub } from "../../gdt/gdtBindingHub";

/** Transport fixture records outgoing frames without opening any network connection. */
class WireFixture implements Transport {
	private receive?: (result: Result<string[], string>) => void;
	private queue: Result<string[], string>[] = [];
	readonly writes: object[] = [];
	failSend = false;
	private timestamp = 0n;
	async send_data(data: string): Promise<Result<void, string>> {
		if (this.failSend) return err("Fixture transport unavailable");
		this.writes.push(JSON.parse(data));
		return ok();
	}
	receive_data(): Promise<Result<string[], string>> {
		const queued = this.queue.shift();
		return queued
			? Promise.resolve(queued)
			: new Promise((resolve) => {
					this.receive = resolve;
				});
	}
	private deliver(result: Result<string[], string>) {
		const receive = this.receive;
		this.receive = undefined;
		if (receive) receive(result);
		else this.queue.push(result);
	}
	declare(name: string, mode: string, type: string, declaration: object = {}) {
		this.deliver(
			ok([
				JSON.stringify({
					name,
					type: "D",
					data: { name, mode, type, declaration },
				}),
			]),
		);
	}
	update(name: string, data: object) {
		this.deliver(
			ok([
				JSON.stringify({
					name,
					type: "U",
					data: { data, ts: String(++this.timestamp) },
				}),
			]),
		);
	}
	disconnect() {
		this.deliver(err("Fixture disconnected"));
	}
	dispose() {
		this.disconnect();
	}
}
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
const valveDeclaration = {
	variants: [
		[17, "Open"],
		[-4, "Closed"],
		[33, "Unknown"],
	],
};
const commandDeclaration = [
	{ name: "id", type: "Message", value: {} },
	{
		name: "command",
		type: "ADT",
		value: {
			variants: [
				[51, { name: "Safe", type: "U32", value: {} }],
				[
					92,
					{ name: GDT_VALVE_REPORTS.OF, type: "Enum", value: valveDeclaration },
				],
				[44, { name: "Ping", type: "Message", value: {} }],
			],
		},
	},
];
const responseDeclaration = [
	{ name: "id", type: "Message", value: {} },
	{ name: "status_code", type: "U32", value: {} },
	{ name: "message", type: "Message", value: {} },
];

function commandFixture() {
	const wire = new WireFixture();
	const table = new GlobalDataTable(new NetworkTopicStream<Transport>(wire));
	const mode = new Enum();
	const operatingModes = Object.values(OPERATING_MODE);
	operatingModes.forEach((name, index) => mode.associate(index, name));
	mode
		.set_active(operatingModes.indexOf(OPERATING_MODE.Checkout))
		._unsafeUnwrap();
	table.initialize_topic(
		GDT_STAND_TOPICS.operatorMode,
		TopicOpenMode.ReadWriteMany,
		DataTypes.Enum,
		mode,
		Temporal.Now.instant(),
	);
	const controller = createGdtStandController(
		table,
		new OperatorEventLog(),
		"live",
	);
	function bootstrap() {
		for (const name of [STREAM_ALIVE_TOPIC, COMMAND_ALIVE_TOPIC]) {
			wire.declare(name, "R", "U32");
			wire.update(name, { int: 1 });
		}
		for (const name of Object.values(GDT_VALVE_REPORTS)) {
			wire.declare(name, "R", "Enum", valveDeclaration);
			wire.update(name, { variant: -4 });
		}
		wire.declare(NILE_COMMAND_TOPIC, "RW", "Group", commandDeclaration);
		wire.update(NILE_COMMAND_TOPIC, [
			{ str: "" },
			{ variant: 44, value: { str: "seed" } },
		]);
		wire.declare(
			NILE_COMMAND_RESPONSE_TOPIC,
			"R",
			"Group",
			responseDeclaration,
		);
	}
	return {
		table,
		wire,
		controller,
		bootstrap,
		dispose() {
			controller.dispose();
			table.dispose();
		},
	};
}

test("checked remote sends reject unavailable and read-only topics without optimistic samples", async () => {
	const wire = new WireFixture();
	const table = new GlobalDataTable(new NetworkTopicStream<Transport>(wire));
	try {
		await assert.rejects(
			table.send_remote_update("missing", new Message("x")),
			/unavailable/,
		);
		wire.declare("read-only", "R", "Message");
		wire.update("read-only", { str: "old" });
		wire.declare("address", "RWM", "Message");
		wire.update("address", { str: "old" });
		await settle();
		await assert.rejects(
			table.send_remote_update("read-only", new Message("x")),
			/unavailable/,
		);
		wire.failSend = true;
		await assert.rejects(
			table.send_remote_update("address", new Message("new")),
			/Fixture transport unavailable/,
		);
		assert.deepEqual(table.get_remote_topic("address")?.sample?.data, {
			str: "old",
		});
		wire.failSend = false;
		await table.send_remote_update("address", new Message("new"));
		assert.equal(wire.writes.length, 1);
		assert.deepEqual(table.get_remote_topic("address")?.sample?.data, {
			str: "old",
		});
		wire.update("address", { str: "new" });
		await settle();
		assert.deepEqual(table.get_remote_topic("address")?.sample?.data, {
			str: "new",
		});
		wire.disconnect();
		await settle();
		await assert.rejects(
			table.send_remote_update("address", new Message("new")),
			/unavailable/,
		);
	} finally {
		table.dispose();
	}
});

test("live command uses declared discriminants and tracks transport failure and terminal responses", async () => {
	const f = commandFixture();
	try {
		f.bootstrap();
		await settle();
		assert.equal(f.controller.getReportedMode(), "CHECKOUT");
		assert.equal(f.controller.getValveStates()?.OF, "CLOSED");
		f.wire.failSend = true;
		const failed = f.controller.requestValve("OF", "OPEN");
		await settle();
		assert.equal(f.controller.getCommandHistory()[0].id, failed);
		assert.equal(f.controller.getCommandHistory()[0].status, "SEND_FAILED");
		assert.deepEqual(f.controller.getCommandActivity(), []);
		f.wire.failSend = false;
		const id = f.controller.requestValve("OF", "OPEN");
		assert.equal(f.controller.getCommandActivity()[0].status, "SENT");
		await settle();
		const frame = f.wire.writes.at(-1) as {
			name: string;
			data: { data: unknown };
		};
		assert.equal(frame.name, NILE_COMMAND_TOPIC);
		assert.deepEqual(frame.data.data, [
			{ str: id },
			{ variant: 92, value: { variant: 17 } },
		]);
		f.wire.update(NILE_COMMAND_RESPONSE_TOPIC, [
			{ str: id },
			{ int: 100 },
			{ str: "Informational" },
		]);
		await settle();
		assert.equal(f.controller.getCommandActivity()[0].status, "SENT");
		f.wire.update(NILE_COMMAND_RESPONSE_TOPIC, [
			{ str: id },
			{ int: 200 },
			{ str: "Accepted" },
		]);
		await settle();
		assert.equal(f.controller.getCommandActivity()[0].status, "ACCEPTED");
		assert.equal(f.controller.getValveStates()?.OF, "CLOSED");
		f.wire.update(GDT_VALVE_REPORTS.OF, { variant: 17 });
		await settle();
		assert.equal(f.controller.getCommandHistory()[0].status, "REPORTED");
		assert.deepEqual(f.controller.getCommandActivity(), []);
	} finally {
		f.dispose();
	}
});

test("live SAFE awaits a response; interrupted requests remain uncertain without retries", async () => {
	const f = commandFixture();
	try {
		f.bootstrap();
		await settle();
		const id = f.controller.requestMode("SAFE");
		await settle();
		assert.equal(f.controller.getCommandActivity()[0].status, "SENT");
		assert.equal(f.controller.getReportedMode(), "SAFE");
		const writes = f.wire.writes.length;
		f.wire.disconnect();
		await settle();
		assert.equal(f.controller.getCommandHistory()[0].status, "UNCERTAIN");
		assert.equal(f.controller.getCommandActivity()[0].id, id);
		f.bootstrap();
		await settle();
		assert.equal(f.wire.writes.length, writes);
		f.wire.update(NILE_COMMAND_RESPONSE_TOPIC, [
			{ str: id },
			{ int: 200 },
			{ str: "Accepted" },
		]);
		await settle();
		assert.equal(f.controller.getCommandHistory()[0].status, "ACCEPTED");
		assert.deepEqual(f.controller.getCommandActivity(), []);
		const second = createGdtStandController(
			f.table,
			new OperatorEventLog(),
			"live",
		);
		try {
			assert.notEqual(second.requestMode("SAFE"), id);
		} finally {
			second.dispose();
		}
	} finally {
		f.dispose();
	}
});

test("address validation accepts TCP hosts and rejects URLs, malformed IPs and invalid ports", async () => {
	for (const address of [
		"127.0.0.1:8369",
		"stand.local:8370",
		"[::1]:8369",
		"localhost:1",
	]) {
		assert.equal(validateStandAddress(` ${address} `), address);
	}
	for (const address of [
		"",
		"127.0.0.1",
		"127.0.0.256:8369",
		"http://stand:8369",
		"stand:0",
		"stand:65536",
		"[::::]:1",
		"a-.local:1",
		"stand:1/path",
	]) {
		assert.throws(() => validateStandAddress(address));
	}
	const wire = new WireFixture();
	const table = new GlobalDataTable(new NetworkTopicStream<Transport>(wire));
	try {
		await assert.rejects(
			requestStandConnection(STREAM_ADDRESS_TOPIC, "localhost:8369", table),
			/unavailable/,
		);
		wire.declare(STREAM_ADDRESS_TOPIC, "RWM", "Message");
		wire.update(STREAM_ADDRESS_TOPIC, { str: "" });
		await settle();
		await assert.rejects(
			requestStandConnection(STREAM_ADDRESS_TOPIC, "localhost:0", table),
		);
		assert.equal(wire.writes.length, 0);
		wire.failSend = true;
		await assert.rejects(
			requestStandConnection(STREAM_ADDRESS_TOPIC, "localhost:8369", table),
			/Fixture transport unavailable/,
		);
		wire.failSend = false;
		assert.equal(
			await requestStandConnection(
				STREAM_ADDRESS_TOPIC,
				"localhost:8369",
				table,
			),
			"localhost:8369",
		);
		assert.equal(wire.writes.length, 1);
		assert.deepEqual(
			table.get_remote_topic(STREAM_ADDRESS_TOPIC)?.sample?.data,
			{ str: "" },
		);
	} finally {
		table.dispose();
	}
});

test("automatic telemetry discovery excludes only named operational topics", async () => {
	const wire = new WireFixture();
	const table = new GlobalDataTable(new NetworkTopicStream<Transport>(wire));
	try {
		for (const name of [
			STREAM_ALIVE_TOPIC,
			COMMAND_ALIVE_TOPIC,
			GDT_VALVE_REPORTS.OF,
			NILE_COMMAND_RESPONSE_TOPIC,
		]) {
			assert.equal(isStandTelemetryTopic(name), false);
			wire.declare(name, "R", "U32");
			wire.update(name, { int: 1 });
		}
		for (const name of [
			"Pressure",
			"Valve States",
			"nile_stand_stream_alive_sensor",
		]) {
			assert.equal(isStandTelemetryTopic(name), true);
			wire.declare(name, "R", "F32");
			wire.update(name, { decimal: 2 });
		}
		await settle();
		assert.deepEqual(
			getGdtTopicCatalog(table)
				.filter(({ name }) => isStandTelemetryTopic(name))
				.map(({ name }) => name)
				.sort(),
			["Pressure", "Valve States", "nile_stand_stream_alive_sensor"].sort(),
		);
	} finally {
		table.dispose();
	}
});

test("local demo commands still use the synchronous simulator and declaration-driven pending labels", () => {
	const table = new GlobalDataTable(
		new NetworkTopicStream<Transport>(new TransportNothing()),
	);
	const demo = createDemoGdtProvider(table);
	const controller = createGdtStandController(
		table,
		new OperatorEventLog(),
		"demo",
	);
	const simulator = new GdtDemoStand(table, false);
	const pending = createGdtPendingCommandSource(table);
	try {
		controller.requestMode("CHECKOUT");
		const id = controller.requestValve("OF", "OPEN");
		assert.deepEqual(pending.getSnapshot().commands, [
			{ id, label: "Oxidizer fill: Open" },
		]);
		simulator.respondToPending(true);
		assert.deepEqual(pending.getSnapshot().commands, []);
		simulator.publishAcceptedValveReport();
		assert.equal(controller.getValveStates()?.OF, "OPEN");
		assert.equal(controller.getCommandHistory()[0].status, "REPORTED");
	} finally {
		pending.dispose();
		controller.dispose();
		simulator.dispose();
		demo.dispose();
		table.dispose();
	}
});

test("pending commands share one underlying lifecycle listener per topic", () => {
	const table = new GlobalDataTable(
		new NetworkTopicStream<Transport>(new TransportNothing()),
	);
	const listenerStarts = new Map<string, number>();
	const hub = createGdtBindingHub(table, (name, listener, sourceTable) => {
		listenerStarts.set(name, (listenerStarts.get(name) ?? 0) + 1);
		return subscribeToGdtTopic(name, listener, sourceTable);
	});
	const pending = createGdtPendingCommandSource(table, hub);
	const otherSubscriber = hub.subscribeTopic(
		NILE_COMMAND_TOPIC,
		() => undefined,
	);
	const demo = createDemoGdtProvider(table);
	try {
		assert.equal(pending.getSnapshot().available, true);
		assert.equal(listenerStarts.get(NILE_COMMAND_TOPIC), 1);
		assert.equal(listenerStarts.get(NILE_COMMAND_RESPONSE_TOPIC), 1);
	} finally {
		otherSubscriber();
		pending.dispose();
		demo.dispose();
		table.dispose();
	}
});
