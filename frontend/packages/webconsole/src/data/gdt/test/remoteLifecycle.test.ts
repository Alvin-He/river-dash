import assert from "node:assert/strict";
import { test } from "vitest";
import { err, ok, type Result } from "neverthrow";
import { GlobalDataTable } from "@river-dash/global-data-source";
import {
	NetworkTopicStream,
	TransportNothing,
	type Transport,
} from "@river-dash/global-data-source/network_stream";
import {
	DataTypes,
	TopicOpenMode,
} from "@river-dash/global-data-source/literals";
import { Enum } from "@river-dash/global-data-source/types";
import { createGdtStandController } from "../../../controller/gdtStandController";
import {
	GDT_STAND_TOPICS,
	GDT_VALVE_REPORTS,
} from "../../../protocol/gdtStandTopics";
import { OperatorEventLog } from "../../../controller/OperatorEventLog";
import { OPERATING_MODE } from "../../../controller/topics";
import { createDiagramDataSource } from "../../../modules/pid/diagramDataSource";
import { createDemoGdtProvider } from "../demoGdtProvider";
import { GdtDemoStand } from "../../../controller/simulators/GdtDemoStand";
import type { Reading } from "@de-nile/pid-viewer";
import {
	COMMAND_ALIVE_TOPIC,
	STREAM_ALIVE_TOPIC,
} from "../../../protocol/nileTopics";

/** In-memory backend reports; no stand, network or command execution. */
class Reports implements Transport {
	private pending?: (result: Result<string[], string>) => void;
	private queue: Result<string[], string>[] = [];
	writes = 0;
	send_data() {
		this.writes++;
		return Promise.resolve(ok());
	}
	receive_data(): Promise<Result<string[], string>> {
		const next = this.queue.shift();
		return next
			? Promise.resolve(next)
			: new Promise((resolve) => {
					this.pending = resolve;
				});
	}
	private deliver(result: Result<string[], string>) {
		const pending = this.pending;
		this.pending = undefined;
		if (pending) pending(result);
		else this.queue.push(result);
	}
	report(name: string, type: string, declaration: object, data: object) {
		this.deliver(
			ok([
				JSON.stringify({
					name,
					type: "D",
					data: { name, mode: "R", type, declaration },
				}),
				JSON.stringify({ name, type: "U", data: { data, ts: "1000000000" } }),
			]),
		);
	}
	disconnect() {
		this.deliver(err("disconnected"));
	}
	dispose() {
		this.disconnect();
	}
}
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
const valveDeclaration = {
	variants: [
		[0, "Open"],
		[1, "Closed"],
		[2, "Unknown"],
	],
};

test("live controls do not use cached or local stand reports after disconnect", async () => {
	const reports = new Reports();
	const table = new GlobalDataTable(new NetworkTopicStream<Transport>(reports));
	const mode = new Enum();
	const operatingModes = Object.values(OPERATING_MODE);
	operatingModes.forEach((value, index) => mode.associate(index, value));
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
	const observed: (string | null)[] = [];
	const stop = controller.subscribeToMode((value) => observed.push(value));
	function connections(value = 1) {
		reports.report(STREAM_ALIVE_TOPIC, "U32", {}, { int: value });
		reports.report(COMMAND_ALIVE_TOPIC, "U32", {}, { int: value });
	}
	try {
		assert.equal(controller.getReportedMode(), null);
		connections();
		await settle();
		assert.equal(controller.getReportedMode(), null); // No valve reports.
		for (const name of Object.values(GDT_VALVE_REPORTS))
			reports.report(name, "Enum", valveDeclaration, { variant: 1 });
		await settle();
		assert.equal(controller.getReportedMode(), "CHECKOUT");
		assert.equal(controller.getValveStates()?.OF, "CLOSED");
		reports.disconnect();
		await settle();
		assert.equal(controller.getReportedMode(), null);
		assert.equal(controller.getValveStates(), null);
		assert.equal(observed.at(-1), null);
		connections();
		await settle();
		assert.equal(controller.getReportedMode(), null); // Old valve reports cannot restore controls.
		assert.equal(controller.getValveStates(), null);
		assert.equal(reports.writes, 0);
	} finally {
		stop();
		controller.dispose();
		table.dispose();
	}
});

test("P&ID reports unavailable immediately and recovers after a new sample", async () => {
	const reports = new Reports();
	const table = new GlobalDataTable(new NetworkTopicStream<Transport>(reports));
	const source = createDiagramDataSource(table);
	const readings: Reading[] = [];
	const stop = source.subscribe("pressure", (reading) =>
		readings.push(reading),
	);
	try {
		reports.report("pressure", "F32", {}, { decimal: 12 });
		await settle();
		assert.equal(readings.at(-1)?.status, "available");
		const available = readings.at(-1);
		assert.equal(
			available?.status === "available" ? available.value : undefined,
			12,
		);
		assert.equal(
			available?.status === "available" ? available.freshness : undefined,
			"unconfirmed",
		);
		reports.disconnect();
		await settle();
		assert.equal(readings.at(-1)?.status, "unavailable");
		const late: Reading[] = [];
		const stopLate = source.subscribe("pressure", (reading) =>
			late.push(reading),
		);
		try {
			assert.equal(late.at(-1)?.status, "unavailable");
			reports.report("pressure", "F32", {}, { decimal: 13 });
			await settle();
			const resumed = late.at(-1);
			assert.equal(
				resumed?.status === "available" ? resumed.value : undefined,
				13,
			);
		} finally {
			stopLate();
		}
	} finally {
		stop();
		table.dispose();
	}
});

test("entering demo after live declarations initializes independent local simulator values", async () => {
	const reports = new Reports();
	const table = new GlobalDataTable(new NetworkTopicStream<Transport>(reports));
	for (const name of Object.values(GDT_VALVE_REPORTS))
		reports.report(name, "Enum", valveDeclaration, { variant: 0 });
	await settle();
	table.replace_transport(new TransportNothing());
	const demo = createDemoGdtProvider(table);
	const controller = createGdtStandController(
		table,
		new OperatorEventLog(),
		"demo",
	);
	const simulator = new GdtDemoStand(table, false);
	try {
		assert.equal(controller.getReportedMode(), "SAFE");
		assert.equal(controller.getValveStates()?.OF, "UNKNOWN");
		assert.equal(table.get_remote_topic(GDT_VALVE_REPORTS.OF), undefined);
		controller.requestMode("CHECKOUT");
		const id = controller.requestValve("OF", "OPEN");
		assert.equal(simulator.getPendingRequests()[0]?.id, id);
		assert.equal(controller.getValveStates()?.OF, "UNKNOWN");
		simulator.respondToPending(true);
		simulator.publishAcceptedValveReport();
		assert.equal(controller.getValveStates()?.OF, "OPEN");
		assert.equal(reports.writes, 0);
	} finally {
		simulator.dispose();
		controller.dispose();
		demo.dispose();
		table.dispose();
	}
});
