import assert from "node:assert/strict";
import { test } from "vitest";
import { GlobalDataTable } from "@river-dash/global-data-source";
import {
	NetworkTopicStream,
	TransportNothing,
} from "@river-dash/global-data-source/network_stream";
import { Message } from "@river-dash/global-data-source/types/types";
import { Temporal } from "temporal-polyfill";
import { createGdtStandController } from "../../../controller/gdtStandController";
import { OperatorEventLog } from "../../../controller/OperatorEventLog";
import { GdtDemoStand } from "../../../controller/simulators/GdtDemoStand";
import { createDemoGdtProvider } from "../../gdt/demoGdtProvider";
import { createGdtPendingCommandSource } from "../pendingCommandSource";
import {
	requestStandConnection,
	validateStandAddress,
} from "../../connections/standConnectionRequests";
import { STREAM_ADDRESS_TOPIC } from "../../../protocol/nileTopics";

function createTable() {
	return new GlobalDataTable(new NetworkTopicStream(new TransportNothing()));
}

test("address validation accepts TCP hosts and rejects malformed destinations", () => {
	for (const address of [
		"127.0.0.1:8369",
		"stand.local:8370",
		"[::1]:8369",
		"localhost:1",
	])
		assert.equal(validateStandAddress(` ${address} `), address);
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
	])
		assert.throws(() => validateStandAddress(address));
});

test("connection request updates an ordinary v2 topic and advances its timestamp", async () => {
	const table = createTable();
	try {
		table.create_topic(
			STREAM_ADDRESS_TOPIC,
			false,
			new Message(""),
			Temporal.Now.instant(),
		);
		const topic = table.get_topic(STREAM_ADDRESS_TOPIC)._unsafeUnwrap();
		const previous = topic.get_last_update_time();
		assert.equal(
			await requestStandConnection(
				STREAM_ADDRESS_TOPIC,
				"localhost:8369",
				table,
			),
			"localhost:8369",
		);
		assert.equal(
			(topic.get_data_reference() as Message).get(),
			"localhost:8369",
		);
		assert.notEqual(topic.get_last_update_time(), previous);
	} finally {
		table.dispose();
	}
});

test("demo command flow uses v2 notify propagation and timestamp-based pending state", () => {
	const table = createTable();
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
		assert.equal(controller.getCommandHistory()[0]?.status, "REPORTED");
	} finally {
		pending.dispose();
		controller.dispose();
		simulator.dispose();
		demo.dispose();
		table.dispose();
	}
});
