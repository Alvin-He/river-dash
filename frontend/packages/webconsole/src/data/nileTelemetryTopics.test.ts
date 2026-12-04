import assert from "node:assert/strict";
import { test } from "vitest";
import type { RemoteTopicState } from "@river-dash/global-data-source";
import { DataTypes, Enum, F32, Group, U32 } from "@river-dash/global-data-source/types";
import { TopicOpenMode } from "@river-dash/global-data-source/literals";
import { createGdtDataSource } from "./gdtDataSource";
import { createNileTelemetryReader, isNileTelemetryTopic, nileAmbiguousFields } from "./nileTelemetryTopics";
import { toTelemetryReadings } from "../modules/telemetry/toTelemetryReadings";
import { toGraphSeries } from "../modules/time-series-graph/toGraphSeries";
import { createDiagramDataSource } from "../modules/pid/diagramDataSource";
import type { Reading } from "@de-nile/pid-viewer";

function frame(info: RemoteTopicState["info"], time: number, data: unknown): RemoteTopicState {
	return {
		info,
		sample: { data, sourceTimestampMs: time, sourceTimestampNs: String(BigInt(time) * 1_000_000n), receivedAtMs: time },
	};
}

const pressure = {
	name: "Fuel Tank Pressure (PSIG)", mode: TopicOpenMode.Read,
	type: DataTypes.F32, declaration: F32.from(0)._unsafeUnwrap(),
};
const stream = {
	name: "nile_stand_stream_alive", mode: TopicOpenMode.Read,
	type: DataTypes.U32, declaration: U32.from(0)._unsafeUnwrap(),
};

function fixture() {
	let topics: RemoteTopicState[] = [];
	let connection: RemoteTopicState | undefined;
	const listeners = new Set<() => void>();
	const source = createGdtDataSource(createNileTelemetryReader({
		getTopics: () => topics,
		subscribe(listener) {
			listeners.add(listener);
			return () => { listeners.delete(listener); };
		},
	}, () => connection), "monotonic", new Map(), nileAmbiguousFields);
	return {
		source,
		publish(next: RemoteTopicState[], report?: RemoteTopicState) {
			topics = next;
			connection = report;
			for (const listener of listeners) listener();
		},
	};
}

test("excludes only known backend operational topics, not configurable NILE measurements", () => {
	for (const name of ["nile_stand_stream_alive", "nile_stand_command_alive", "nile_stand_stream_addr",
		"nile_stand_command_addr", "nile_stand_command", "nile_stand_command_response", "nile_messages",
		"Valve_Fuel_Pressure", "Valve_Fuel_Run", "Valve_Fuel_Vent", "Valve_Ox_Pressure",
		"Valve_Ox_Run", "Valve_Ox_Vent", "Valve_Ox_Fill"]) {
		assert.equal(isNileTelemetryTopic(name), false, name);
	}
	for (const name of [pressure.name, "Valve States", "System State Class", "System Faults",
		"NILE Stand Version", "Valve_Custom", "nile_stand_custom_measurement"]) {
		assert.equal(isNileTelemetryTopic(name), true, name);
	}
	const f = fixture();
	const report = frame(stream, 1, { int: 1 });
	f.publish([report, frame(pressure, 2, { decimal: 42 })], report);
	assert.deepEqual(f.source.getSnapshot().channels.map(c => c.id), [`gdt/${pressure.name}`]);
	assert.equal(f.source.getSnapshot().channels[0].unit, "");
});

test("stand disconnect invalidates current readings, retains history and waits for a new sample", () => {
	const f = fixture();
	const first = frame(pressure, 10, { decimal: 0 });
	const connected = frame(stream, 1, { int: 1 });
	const disconnected = frame(stream, 2, { int: 0 });
	const stop = f.source.subscribe(() => {});
	const received: Reading[] = [];
	const stopDiagram = createDiagramDataSource(f.source).subscribe(`gdt/${pressure.name}`, r => received.push(r));
	f.publish([first]);
	assert.equal(received.at(-1)?.status, "unavailable");
	const second = frame(pressure, 11, { decimal: 0 });
	f.publish([second], connected);
	assert.deepEqual(received.at(-1), { status: "available", value: 0, freshness: "unconfirmed" });
	f.publish([second], disconnected);
	assert.equal(received.at(-1)?.status, "unavailable");
	assert.equal(toTelemetryReadings(f.source.getSnapshot())[0].value, "—");
	assert.deepEqual(toGraphSeries(f.source.getSnapshot())[0].points.map(p => p.value), [0]);
	// An old connection report cannot revive the last sample.
	f.publish([second], connected);
	assert.equal(received.at(-1)?.status, "unavailable");
	const reconnected = frame(stream, 3, { int: 1 });
	f.publish([second], reconnected);
	assert.equal(received.at(-1)?.status, "unavailable");
	f.publish([frame(pressure, 12, { decimal: 25 })], reconnected);
	assert.deepEqual(received.at(-1), { status: "available", value: 25, freshness: "unconfirmed" });
	assert.equal(toGraphSeries(f.source.getSnapshot())[0].points.at(-1)?.breakBefore, true);
	stopDiagram();
	stop();
});

test("retains raw NILE valve record values but refuses ambiguous diagram bindings", () => {
	const f = fixture();
	const states = new Enum();
	states.associate(-1, "Closed");
	states.associate(0, "Unknown");
	states.associate(1, "Open");
	const declaration = new Group();
	for (const label of ["Fuel Backpressure Valve", "Fuel Run Valve", "Fuel Backpressure Valve",
		"Fuel Run Valve", "Fuel Fill Valve"]) declaration.add_value(states, label, DataTypes.Enum);
	const valves = {
		name: "Valve States", mode: TopicOpenMode.Read,
		type: DataTypes.Record, declaration,
	};
	const report = frame(stream, 1, { int: 1 });
	f.publish([frame(valves, 2, [{ variant: 1 }, { variant: -1 }, { variant: 0 }, { variant: 1 }, { variant: -1 }])], report);
	const snapshot = f.source.getSnapshot();
	assert.equal(snapshot.channels.length, 5);
	assert.equal(new Set(snapshot.channels.map(c => c.id)).size, 5);
	assert.ok(snapshot.channels.every(c => c.ambiguousLabel));
	assert.deepEqual(toTelemetryReadings(snapshot).map(r => r.value), ["Open (ambiguous label)",
		"Closed (ambiguous label)", "Unknown (ambiguous label)", "Open (ambiguous label)", "Closed (ambiguous label)"]);
	for (const channel of snapshot.channels) {
		const readings: Reading[] = [];
		const stop = createDiagramDataSource(f.source).subscribe(channel.id, r => readings.push(r));
		assert.equal(readings.at(-1)?.status, "invalid");
		stop();
	}
});
