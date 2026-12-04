import { expect, it } from "vitest";
import { err, ok, type Result } from "neverthrow";
import { GlobalDataTable, REMOTE_TOPIC_CHANGED, REMOTE_STREAM_DISCONNECTED } from "@river-dash/global-data-source";
import { NetworkTopicStream, type Transport } from "@river-dash/global-data-source/network_stream";
import { createPendingCommandSource, COMMAND_TOPIC, RESPONSE_TOPIC } from "../../data/pendingCommandTracker";
import { createStatusSource } from "../../data/statusSource";
import { STREAM_ALIVE_TOPIC, COMMAND_ALIVE_TOPIC } from "../../data/standConnectionTopics";
import { LOG_TOPIC } from "../../data/nileMessages";
import { createCommunicationLog } from "../../data/communicationLogSource";
import { standConnection } from "./statusModel";
import { STREAM_ADDRESS_TOPIC, COMMAND_ADDRESS_TOPIC, isStandAddressTopic } from "../../data/standConnectionTopics";
import { createLiveStandController, type StandReportBindings } from "../../controller/liveStandController";
import { NILE_STAND_REPORTS } from "../../controller/nileStandReports";

/** Delivers backend-format frames through the real GDT decoder without hardware. */
class FixtureTransport implements Transport {
	private receive: ((result: Result<string[], string>) => void) | undefined;
	private queue: Result<string[], string>[] = [];
	writes = 0;
	async send_data() {
		this.writes++;
		return ok();
	}
	receive_data(): Promise<Result<string[], string>> {
		const next = this.queue.shift();
		if (next) return Promise.resolve(next);
		return new Promise((resolve) => { this.receive = resolve; });
	}
	private deliver(result: Result<string[], string>) {
		if (!this.receive) {
			this.queue.push(result);
			return;
		}
		const resolve = this.receive;
		this.receive = undefined;
		resolve(result);
	}
	push(message: object) { this.deliver(ok([JSON.stringify(message)])); }
	disconnect() { this.deliver(err("WebSocket disconnected")); }
}

function fixture(bindings: StandReportBindings = NILE_STAND_REPORTS) {
	const transport = new FixtureTransport();
	const stream = new NetworkTopicStream(transport);
	const table = new GlobalDataTable(stream);
	const read = (name: string) => table.get_remote_topic(name);
	function subscribe(refresh: () => void, disconnect?: () => void) {
		table.addEventListener(REMOTE_TOPIC_CHANGED, refresh);
		if (disconnect) table.addEventListener(REMOTE_STREAM_DISCONNECTED, disconnect);
		return () => {
			table.removeEventListener(REMOTE_TOPIC_CHANGED, refresh);
			if (disconnect) table.removeEventListener(REMOTE_STREAM_DISCONNECTED, disconnect);
		};
	}
	const status = createStatusSource({ read, subscribe });
	const pending = createPendingCommandSource(read, subscribe);
	const communication = createCommunicationLog(read, subscribe, status);
	const controller = createLiveStandController({ read, subscribe }, bindings);
	let ts = 0n;
	return {
		status, pending, transport, controller, communication,
		declare(name: string, type: string, mode = "R", declaration: object = {}) {
			transport.push({ name, type: "D", data: { name, mode, type, declaration } });
		},
		update(name: string, data: object, timestamp = ++ts) {
			transport.push({ name, type: "U", data: { data, ts: String(timestamp) } });
		},
		connected() {
			const { streamConnected, commandConnected } = status.getSnapshot();
			return standConnection(streamConnected, commandConnected);
		},
		settle: () => new Promise<void>((resolve) => setTimeout(resolve, 0)),
		dispose() { communication.dispose(); status.dispose(); pending.dispose(); controller.dispose(); stream.stop(); transport.disconnect(); },
	};
}

it("uses the backend's two U32 connection reports, not declaration defaults or receipt age", async () => {
	const f = fixture();
	try {
		f.declare(STREAM_ALIVE_TOPIC, "U32");
		f.declare(COMMAND_ALIVE_TOPIC, "U32");
		await f.settle();
		expect(f.connected()).toBeUndefined();
		f.update(STREAM_ALIVE_TOPIC, { int: 1 });
		await f.settle();
		expect(f.connected()).toBeUndefined();
		f.update(COMMAND_ALIVE_TOPIC, { int: 1 });
		await f.settle();
		expect(f.connected()).toBe(true);
		f.update(COMMAND_ALIVE_TOPIC, { int: 0 });
		await f.settle();
		expect(f.connected()).toBe(false);
		f.update(COMMAND_ALIVE_TOPIC, { int: 2 });
		await f.settle();
		expect(f.connected()).toBeUndefined();
		f.declare(COMMAND_ALIVE_TOPIC, "U32", "RW");
		f.update(COMMAND_ALIVE_TOPIC, { int: 1 });
		await f.settle();
		expect(f.connected()).toBeUndefined();
		expect(f.transport.writes).toBe(0);
	} finally { f.dispose(); }
});

it("clears connection reports on transport loss and preserves the latest qualifying log", async () => {
	const f = fixture();
	try {
		f.declare(STREAM_ALIVE_TOPIC, "U32");
		f.declare(COMMAND_ALIVE_TOPIC, "U32");
		f.declare(LOG_TOPIC, "Message", "RWM");
		f.update(STREAM_ALIVE_TOPIC, { int: 1 });
		f.update(COMMAND_ALIVE_TOPIC, { int: 1 });
		f.update(LOG_TOPIC, { str: "1\u00b5s [ERR] <Stand> Test error\n" });
		await f.settle();
		expect(f.connected()).toBe(true);
		expect(f.status.getSnapshot().latestLog?.message).toBe("Test error");
		f.transport.disconnect();
		await f.settle();
		expect(f.connected()).toBeUndefined();
		f.declare(LOG_TOPIC, "Message", "RWM");
		f.update(LOG_TOPIC, { str: "2\u00b5s [INF] <Stand> Routine message\n" });
		await f.settle();
		expect(f.connected()).toBeUndefined();
		expect(f.status.getSnapshot().latestLog?.message).toBe("Test error");
		f.declare(STREAM_ALIVE_TOPIC, "U32");
		f.declare(COMMAND_ALIVE_TOPIC, "U32");
		f.update(STREAM_ALIVE_TOPIC, { int: 1 });
		f.update(COMMAND_ALIVE_TOPIC, { int: 1 });
		f.update(LOG_TOPIC, { str: "3\u00b5s [CRT] <Stand> Test critical\n" });
		await f.settle();
		expect(f.connected()).toBe(true);
		expect(f.status.getSnapshot().latestLog?.severity).toBe("CRITICAL");
	} finally { f.dispose(); }
});

it("correlates command and response frames using the existing Group/ADT schema", async () => {
	const f = fixture();
	try {
		f.declare(COMMAND_TOPIC, "Group", "RW", [
			{ name: "id", type: "Message", value: {} },
			{ name: "command", type: "ADT", value: { variants: [
				[0, { name: "Safe", type: "U32", value: {} }],
			] } },
		]);
		f.declare(RESPONSE_TOPIC, "Group", "R", [
			{ name: "id", type: "Message", value: {} },
			{ name: "status_code", type: "U32", value: {} },
			{ name: "message", type: "Message", value: {} },
		]);
		f.update(COMMAND_TOPIC, [{ str: "test-id" }, { variant: 0, value: { int: 0 } }]);
		await f.settle();
		expect(f.pending.getSnapshot().commands).toEqual([{ id: "test-id", label: "Safe" }]);
		f.transport.disconnect();
		await f.settle();
		expect(f.pending.getSnapshot()).toEqual({ available: false, commands: [{ id: "test-id", label: "Safe" }] });
		f.update(RESPONSE_TOPIC, [{ str: "test-id" }, { int: 502 }, { str: "Ignored without declaration" }]);
		await f.settle();
		expect(f.pending.getSnapshot().commands).toEqual([{ id: "test-id", label: "Safe" }]);
		f.declare(RESPONSE_TOPIC, "Group", "R", [
			{ name: "id", type: "Message", value: {} },
			{ name: "status_code", type: "U32", value: {} },
			{ name: "message", type: "Message", value: {} },
		]);
		f.update(RESPONSE_TOPIC, [{ str: "test-id" }, { int: 502 }, { str: "Test failure" }]);
		await f.settle();
		expect(f.pending.getSnapshot().commands).toEqual([]);
		expect(f.transport.writes).toBe(0);
	} finally { f.dispose(); }
});


it("does not let older queued connection reports replace bootstrap state", async () => {
	const f = fixture();
	try {
		f.declare(STREAM_ALIVE_TOPIC, "U32");
		f.declare(COMMAND_ALIVE_TOPIC, "U32");
		f.update(STREAM_ALIVE_TOPIC, { int: 0 }, 10n);
		f.update(COMMAND_ALIVE_TOPIC, { int: 1 }, 10n);
		await f.settle();
		expect(f.connected()).toBe(false);
		f.update(STREAM_ALIVE_TOPIC, { int: 1 }, 9n);
		await f.settle();
		expect(f.connected()).toBe(false);
		f.update(STREAM_ALIVE_TOPIC, { int: 1 }, 11n);
		await f.settle();
		expect(f.connected()).toBe(true);
		f.transport.disconnect();
		await f.settle();
		expect(f.connected()).toBeUndefined();
		f.declare(STREAM_ALIVE_TOPIC, "U32");
		f.declare(COMMAND_ALIVE_TOPIC, "U32");
		f.update(STREAM_ALIVE_TOPIC, { int: 1 }, 1n);
		f.update(COMMAND_ALIVE_TOPIC, { int: 1 }, 1n);
		await f.settle();
		expect(f.connected()).toBe(true);
	} finally { f.dispose(); }
});

it("uses the corrected pressure declaration but does not trust the legacy variant", async () => {
	const f = fixture();
	const enumValue = { variants: [[0, "Open"], [1, "Closed"], [2, "Unknown"]] };
	function declarePressure(correct: boolean) {
		const variants = correct ? [
			[2, { name: "Valve_Fuel_Pressure", type: "Enum", value: enumValue }],
			[6, { name: "Valve_Ox_Pressure", type: "Enum", value: enumValue }],
		] : [[2, { name: "Valve_Ox_Pressure", type: "Enum", value: enumValue }]];
		f.declare(COMMAND_TOPIC, "Group", "RW", [
			{ name: "id", type: "Message", value: {} },
			{ name: "command", type: "ADT", value: { variants } },
		]);
	}
	try {
		f.declare(RESPONSE_TOPIC, "Group", "R", [
			{ name: "id", type: "Message", value: {} },
			{ name: "status_code", type: "U32", value: {} },
			{ name: "message", type: "Message", value: {} },
		]);
		declarePressure(false);
		f.update(COMMAND_TOPIC, [{ str: "legacy" }, { variant: 2, value: { variant: 0 } }]);
		await f.settle();
		expect(f.pending.getSnapshot().commands[0]?.label).toContain("ambiguous");
		declarePressure(true);
		f.update(COMMAND_TOPIC, [{ str: "fuel" }, { variant: 2, value: { variant: 0 } }]);
		f.update(COMMAND_TOPIC, [{ str: "oxidizer" }, { variant: 6, value: { variant: 1 } }]);
		await f.settle();
		expect(f.pending.getSnapshot().commands.slice(1)).toEqual([
			{ id: "fuel", label: "Fuel pressure: Open" },
			{ id: "oxidizer", label: "Oxidizer pressure: Close" },
		]);
		expect(f.transport.writes).toBe(0);
	} finally { f.dispose(); }
});


const standValveDeclaration = { variants: [[-1, "Closed"], [0, "Unknown"], [1, "Open"]] };
const standValveNames = ["Fuel Backpressure Valve", "Fuel Run Valve",
	"Fuel Backpressure Valve", "Fuel Run Valve", "Fuel Fill Valve"];

function valveFields(names: string[], declaration = standValveDeclaration) {
	return names.map((name) => ({ name, type: "Enum", value: declaration }));
}

it("reads the NILE 2.3.0 record without assigning duplicated names to valves", async () => {
	const f = fixture();
	try {
		f.declare(STREAM_ALIVE_TOPIC, "U32");
		f.update(STREAM_ALIVE_TOPIC, { int: 1 });
		f.declare("Valve States", "Record", "R", valveFields(standValveNames));
		f.declare("System State Class", "Enum", "R", { variants: [[0, "Fault Triggered"], [1, "Hot Enviornment"], [2, "Nominal"], [3, "Manually Safed"], [4, "Ready To Fire"]] });
		await f.settle();
		expect(f.controller.getSnapshot().valves.map((v) => v.state)).toEqual(Array(5).fill(null));
		f.update("Valve States", [1, -1, 0, 1, -1].map((variant) => ({ variant })), 10n);
		f.update("System State Class", { variant: 2 });
		await f.settle();
		expect(f.controller.getSnapshot()).toEqual({
			classification: "Nominal",
			valves: standValveNames.map((label, id) => ({
				id, label, ambiguous: true, state: null,
			})),
		});
		const before = f.controller.getSnapshot();
		// Backend command metadata is not a stand report.
		f.declare("Valve_Ox_Fill", "Enum", "R", standValveDeclaration);
		f.update("Valve_Ox_Fill", { variant: 1 });
		f.declare(RESPONSE_TOPIC, "Group", "R", [
			{ name: "id", type: "Message", value: {} },
			{ name: "status_code", type: "U32", value: {} },
			{ name: "message", type: "Message", value: {} },
		]);
		f.update(RESPONSE_TOPIC, [{ str: "request" }, { int: 200 }, { str: "Accepted" }]);
		await f.settle();
		expect(f.controller.getSnapshot()).toBe(before);
		f.update("Valve States", Array(5).fill({ variant: 1 }), 9n);
		await f.settle();
		expect(f.controller.getSnapshot()).toBe(before);
		f.update("Valve States", Array(5).fill({ variant: 0 }), 11n);
		await f.settle();
		expect(f.controller.getSnapshot().valves[4].state).toBeNull();
		expect(f.transport.writes).toBe(0);
	} finally { f.dispose(); }
});

it("derives equipment count and enum values from the configured report declarations", async () => {
	const bindings = { valveStates: "Equipment", classification: "State", streamAlive: "Link" };
	const f = fixture(bindings);
	try {
		f.declare("Link", "U32");
		f.update("Link", { int: 1 });
		const declaration = { variants: [[9, "Closed"], [-7, "Open"], [42, "Unknown"]] };
		f.declare("Equipment", "Record", "R", valveFields(["First", "Second"], declaration));
		f.update("Equipment", [{ variant: -7 }, { variant: 9 }], 10n);
		await f.settle();
		expect(f.controller.getSnapshot().valves.map((v) => [v.label, v.state])).toEqual([
			["First", "Open"], ["Second", "Closed"],
		]);
		const before = f.controller.getSnapshot();
		f.update("Equipment", [{ variant: 9 }, { variant: -7 }], 9n);
		await f.settle();
		expect(f.controller.getSnapshot()).toBe(before);
		f.declare("Equipment", "Record", "R", valveFields(["New valve"], declaration));
		await f.settle();
		expect(f.controller.getSnapshot().valves).toEqual([
			{ id: 0, label: "New valve", state: null, ambiguous: false },
		]);
		f.update("Equipment", [{ variant: 42 }]);
		await f.settle();
		expect(f.controller.getSnapshot().valves[0].state).toBe("Unknown");
		f.declare("Equipment", "Record", "RW", valveFields(["New valve"], declaration));
		await f.settle();
		expect(f.controller.getSnapshot().valves).toEqual([]);
		expect(f.transport.writes).toBe(0);
	} finally { f.dispose(); }
});

it("invalidates reports on stand and browser disconnects until new samples arrive", async () => {
	const f = fixture();
	try {
		f.declare(STREAM_ALIVE_TOPIC, "U32");
		f.update(STREAM_ALIVE_TOPIC, { int: 1 });
		f.declare("Valve States", "Record", "R", valveFields(["Valve"]));
		f.update("Valve States", [{ variant: 1 }]);
		await f.settle();
		expect(f.controller.getSnapshot().valves[0].state).toBe("Open");
		f.update(STREAM_ALIVE_TOPIC, { int: 0 });
		await f.settle();
		expect(f.controller.getSnapshot().valves[0].state).toBeNull();
		f.update(STREAM_ALIVE_TOPIC, { int: 1 });
		await f.settle();
		expect(f.controller.getSnapshot().valves[0].state).toBeNull();
		f.update("Valve States", [{ variant: -1 }]);
		await f.settle();
		expect(f.controller.getSnapshot().valves[0].state).toBe("Closed");
		f.transport.disconnect();
		await f.settle();
		expect(f.controller.getSnapshot().valves).toEqual([]);
		f.declare(STREAM_ALIVE_TOPIC, "U32");
		f.update(STREAM_ALIVE_TOPIC, { int: 1 });
		f.declare("Valve States", "Record", "R", valveFields(["Valve"]));
		f.update("Valve States", [{ variant: 0 }], 1n);
		await f.settle();
		expect(f.controller.getSnapshot().valves[0].state).toBe("Unknown");
		expect(f.transport.writes).toBe(0);
	} finally { f.dispose(); }
});


it("reports configured addresses separately from connectivity and clears them on disconnect", async () => {
	const f = fixture();
	try {
		f.declare(STREAM_ADDRESS_TOPIC, "Message");
		f.declare(COMMAND_ADDRESS_TOPIC, "Message");
		f.declare(STREAM_ALIVE_TOPIC, "U32");
		await f.settle();
		expect(f.status.getSnapshot().streamAddress).toBeUndefined();
		expect(f.status.getSnapshot().commandAddress).toBeUndefined();
		f.update(STREAM_ADDRESS_TOPIC, { str: "127.0.0.1:9001" }, 10n);
		f.update(COMMAND_ADDRESS_TOPIC, { str: "[::1]:9002" }, 10n);
		f.update(STREAM_ALIVE_TOPIC, { int: 0 }, 10n);
		await f.settle();
		expect(f.status.getSnapshot().streamAddress).toBe("127.0.0.1:9001");
		expect(f.status.getSnapshot().commandAddress).toBe("[::1]:9002");
		expect(f.connected()).toBe(false);
		f.update(STREAM_ADDRESS_TOPIC, { str: "127.0.0.1:9003" }, 9n);
		await f.settle();
		expect(f.status.getSnapshot().streamAddress).toBe("127.0.0.1:9001");
		f.transport.disconnect();
		await f.settle();
		expect(f.status.getSnapshot().streamAddress).toBeUndefined();
		expect(f.status.getSnapshot().commandAddress).toBeUndefined();
		expect(f.connected()).toBeUndefined();
		f.declare(STREAM_ADDRESS_TOPIC, "Message");
		f.update(STREAM_ADDRESS_TOPIC, { str: "127.0.0.1:9004" }, 1n);
		await f.settle();
		expect(f.status.getSnapshot().streamAddress).toBe("127.0.0.1:9004");
		expect(f.status.getSnapshot().commandAddress).toBeUndefined();
		expect(f.transport.writes).toBe(0);
	} finally { f.dispose(); }
});

it("does not treat writable or incompatible declarations as configured addresses", async () => {
	const f = fixture();
	try {
		f.declare(STREAM_ADDRESS_TOPIC, "Message", "RWM");
		f.declare(COMMAND_ADDRESS_TOPIC, "U32");
		f.update(STREAM_ADDRESS_TOPIC, { str: "127.0.0.1:9001" });
		f.update(COMMAND_ADDRESS_TOPIC, { int: 123 });
		await f.settle();
		expect(f.status.getSnapshot().streamAddress).toBeUndefined();
		expect(f.status.getSnapshot().commandAddress).toBeUndefined();
	} finally { f.dispose(); }
});

it("classifies configured address topics without excluding unrelated stand measurements", () => {
	expect(isStandAddressTopic(STREAM_ADDRESS_TOPIC)).toBe(true);
	expect(isStandAddressTopic(COMMAND_ADDRESS_TOPIC)).toBe(true);
	expect(isStandAddressTopic("Valve States")).toBe(false);
	expect(isStandAddressTopic("Sensor address")).toBe(false);
});


it("records all stand log severities without changing the status bar filter", async () => {
	const f = fixture();
	try {
		f.declare(LOG_TOPIC, "Message", "RWM");
		for (const [index, marker] of ["DBG", "INF", "WRN", "ERR", "CRT", "INF"].entries()) {
			f.update(LOG_TOPIC, { str: `${index + 1}µs [${marker}] <Stand> Message [CRT]\nsecond line\n` });
		}
		await f.settle();
		const entries = f.communication.log.snapshot();
		expect(entries.map((entry) => entry.severity)).toEqual([
			"info", "critical", "error", "warning", "info", "debug",
		]);
		expect(entries[0].message).toBe("6µs <Stand> Message [CRT]\nsecond line");
		expect(entries.every((entry) => entry.kind === "LOG")).toBe(true);
		expect(Number.isFinite(Date.parse(entries[0].occurredAt))).toBe(true);
		expect(f.status.getSnapshot().latestLog?.timestampMicros).toBe("5");
		f.update(LOG_TOPIC, { str: "[ERR] unrecognized header" });
		await f.settle();
		expect(f.communication.log.snapshot()[0]).toMatchObject({
			kind: "LOG", severity: "unknown", message: "[ERR] unrecognized header",
		});
		expect(f.status.getSnapshot().latestLog?.timestampMicros).toBe("5");
		expect(f.transport.writes).toBe(0);
	} finally { f.dispose(); }
});

it("records requests and responses with IDs, including replies without an observed request", async () => {
	const f = fixture();
	try {
		f.declare(COMMAND_TOPIC, "Group", "RW", [
			{ name: "id", type: "Message", value: {} },
			{ name: "command", type: "ADT", value: { variants: [
				[0, { name: "Safe", type: "U32", value: {} }],
			] } },
		]);
		f.declare(RESPONSE_TOPIC, "Group", "R", [
			{ name: "id", type: "Message", value: {} },
			{ name: "status_code", type: "U32", value: {} },
			{ name: "message", type: "Message", value: {} },
		]);
		f.update(COMMAND_TOPIC, [{ str: "observed" }, { variant: 0, value: { int: 0 } }]);
		f.update(RESPONSE_TOPIC, [{ str: "observed" }, { int: 100 }, { str: "Received" }]);
		await f.settle();
		expect(f.pending.getSnapshot().commands).toHaveLength(1);
		f.update(RESPONSE_TOPIC, [{ str: "observed" }, { int: 502 }, { str: "Failed" }]);
		f.update(RESPONSE_TOPIC, [{ str: "earlier" }, { int: 200 }, { str: "Success" }]);
		await f.settle();
		const entries = f.communication.log.snapshot();
		expect(entries.map(({ kind, commandId, message, severity }) => ({ kind, commandId, message, severity }))).toEqual([
			{ kind: "RESPONSE", commandId: "earlier", message: "200: Success", severity: "info" },
			{ kind: "RESPONSE", commandId: "observed", message: "502: Failed", severity: "error" },
			{ kind: "RESPONSE", commandId: "observed", message: "100: Received", severity: "info" },
			{ kind: "REQUEST", commandId: "observed", message: "Safe", severity: "info" },
		]);
		expect(f.pending.getSnapshot().commands).toEqual([]);
		expect(f.transport.writes).toBe(0);
	} finally { f.dispose(); }
});

it("preserves observed history across disconnects without duplicating unchanged samples", async () => {
	const f = fixture();
	try {
		f.declare(STREAM_ALIVE_TOPIC, "U32");
		f.declare(LOG_TOPIC, "Message", "RWM");
		f.update(STREAM_ALIVE_TOPIC, { int: 1 });
		f.update(LOG_TOPIC, { str: "1µs [INF] <Stand> Before disconnect" });
		await f.settle();
		const before = f.communication.log.snapshot();
		f.update(STREAM_ALIVE_TOPIC, { int: 1 });
		f.declare(COMMAND_ALIVE_TOPIC, "U32");
		await f.settle();
		expect(f.communication.log.snapshot()).toBe(before);
		f.transport.disconnect();
		await f.settle();
		expect(f.communication.log.snapshot()[0]).toMatchObject({
			kind: "SYSTEM", message: "Telemetry connection: report unavailable", severity: "warning",
		});
		f.declare(LOG_TOPIC, "Message", "RWM");
		f.update(LOG_TOPIC, { str: "1µs [INF] <Stand> After reconnect" });
		await f.settle();
		expect(f.communication.log.snapshot().map((entry) => entry.message)).toEqual([
			"1µs <Stand> After reconnect", "Telemetry connection: report unavailable",
			"1µs <Stand> Before disconnect", "Telemetry connection: connected",
		]);
		const after = f.communication.log.snapshot();
		f.communication.dispose();
		f.update(LOG_TOPIC, { str: "2µs [ERR] <Stand> After disposal" });
		await f.settle();
		expect(f.communication.log.snapshot()).toBe(after);
	} finally { f.dispose(); }
});


it("accepts a restarted connection report clock after a new declaration", async () => {
	const f = fixture();
	try {
		f.declare(STREAM_ALIVE_TOPIC, "U32");
		f.update(STREAM_ALIVE_TOPIC, { int: 0 }, 100n);
		await f.settle();
		expect(f.status.getSnapshot().streamConnected).toBe(false);
		f.declare(STREAM_ALIVE_TOPIC, "U32");
		f.update(STREAM_ALIVE_TOPIC, { int: 1 }, 1n);
		await f.settle();
		expect(f.status.getSnapshot().streamConnected).toBe(true);
		expect(f.transport.writes).toBe(0);
	} finally { f.dispose(); }
});
