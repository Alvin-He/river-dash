import assert from "node:assert/strict";
import { test } from "vitest";
import { err, ok, type Result } from "neverthrow";
import {
	GlobalDataTable,
	REMOTE_TOPIC_CHANGED,
	type RemoteTopicState,
} from "@river-dash/global-data-source";
import {
	NetworkTopicStream,
	type Transport,
} from "@river-dash/global-data-source/network_stream";
import {
	ADT,
	DataTypes,
	Enum,
	F32,
	Group,
	I32,
	Message,
	U64,
} from "@river-dash/global-data-source/types";
import { TopicOpenMode } from "@river-dash/global-data-source/literals";
import { createGdtDataSource, type RemoteTopicReader } from "./gdtDataSource";
import { flattenGdtTopic } from "./gdtChannels";
import {
	toTelemetryReadings,
	formatReceiptAge,
} from "../modules/telemetry/toTelemetryReadings";
import { toGraphSeries } from "../modules/time-series-graph/toGraphSeries";
import { getLatestSampleTime, splitGraphSegments } from "../modules/time-series-graph/graphMath";

const WALL = 1_800_000_000_000;
const info = (name = "pressure"): RemoteTopicState["info"] => ({
	name,
	mode: TopicOpenMode.Read,
	type: DataTypes.F32,
	declaration: F32.from(0)._unsafeUnwrap(),
});
const frame = (
	declaration: RemoteTopicState["info"],
	ms: number,
	receivedAtMs: number,
	data: unknown,
): RemoteTopicState => ({
	info: declaration,
	sample: {
		data,
		sourceTimestampMs: ms,
		sourceTimestampNs: String(BigInt(ms) * 1_000_000n),
		receivedAtMs,
	},
});

/** Deterministic input port used to exercise the provider independently of GDT. */
function fixture(clock: "unix" | "monotonic" = "monotonic", limits = new Map<string, number>()) {
	let topics: readonly RemoteTopicState[] = [];
	const callbacks = new Set<() => void>();
	const reader: RemoteTopicReader = {
		getTopics: () => topics,
		subscribe(callback) {
			callbacks.add(callback);
			return () => {
				callbacks.delete(callback);
			};
		},
	};
	return {
		source: createGdtDataSource(reader, clock, limits),
		publish(next: RemoteTopicState[]) {
			topics = next;
			for (const callback of callbacks) callback();
		},
		subscriptions: () => callbacks.size,
	};
}

test("discovers declarations without reading filler values and shares immutable snapshots", () => {
	const f = fixture();
	const declaration = info();
	assert.deepEqual(f.source.getSnapshot(), { origin: "live", channels: [] });
	f.publish([{ info: declaration, sample: undefined }]);
	const empty = f.source.getSnapshot();
	assert.equal(empty.channels[0].freshness?.availability, "not-received");
	assert.equal(toTelemetryReadings(empty)[0].value, "—");
	assert.deepEqual(toGraphSeries(empty)[0].points, []);
	let notifications = 0;
	const callback = () => {
		notifications++;
	};
	const first = f.source.subscribe(callback);
	const second = f.source.subscribe(callback);
	assert.equal(f.subscriptions(), 1);
	f.publish([frame(declaration, 20, WALL, { decimal: 0 })]);
	assert.equal(notifications, 2);
	const received = f.source.getSnapshot();
	assert.equal(received, f.source.getSnapshot());
	assert.equal(toTelemetryReadings(received, WALL + 2000)[0].value, "0");
	assert.equal(toTelemetryReadings(received, WALL + 2000)[0].age, "2s");
	assert.equal(toGraphSeries(received)[0].points[0].timestamp, 20);
	assert.equal(received.channels[0].freshness?.sourceClock, "monotonic");
	assert.equal(empty.channels[0].freshness?.availability, "not-received");
	first();
	first();
	f.publish([frame(declaration, 1020, WALL + 5000, { decimal: 42 })]);
	assert.equal(notifications, 3);
	assert.equal(
		toGraphSeries(f.source.getSnapshot())[0].points.at(-1)?.timestamp,
		1020,
	);
	assert.equal(toGraphSeries(received)[0].points.length, 1);
	second();
	assert.equal(f.subscriptions(), 0);
	f.publish([frame(declaration, 2020, WALL + 6000, { decimal: 43 })]);
	assert.equal(notifications, 3);
	assert.equal(toTelemetryReadings(f.source.getSnapshot(), WALL + 7000)[0].value, "43");
});

test("preserves Unix publisher time, source nanoseconds and receipt time", () => {
	const f = fixture("unix");
	f.publish([frame(info(), WALL - 3000, WALL, { decimal: 5 })]);
	const current = f.source.getSnapshot();
	const channel = current.channels[0];
	assert.equal(channel.kind, "number");
	if (channel.kind !== "number") throw new Error("Expected numeric channel");
	assert.equal(
		channel.samples[0].sourceTimestampNs,
		String(BigInt(WALL - 3000) * 1_000_000n),
	);
	assert.equal(channel.samples[0].timestamp, WALL - 3000);
	assert.equal(channel.samples[0].receivedAtMs, WALL);
	assert.equal(channel.freshness?.sourceClock, "unix");
	assert.equal(toTelemetryReadings(current, WALL + 2000)[0].age, "2s");
	assert.equal(formatReceiptAge(undefined, WALL), "—");
});

test("aligns topics by publisher time despite different receipt times and redeclarations", () => {
	const f = fixture();
	const a = info("pressure-a");
	const b = info("pressure-b");
	const stop = f.source.subscribe(() => {});
	const firstA = frame(a, 1000, WALL, { decimal: 1 });
	f.publish([firstA]);
	f.publish([firstA, frame(b, 900, WALL + 500, { decimal: 2 })]);
	let series = toGraphSeries(f.source.getSnapshot());
	assert.deepEqual(series.map((entry) => entry.points[0].timestamp), [1000, 900]);
	assert.equal(getLatestSampleTime(series), 1000);

	// The same publisher instant must plot at the same X position, regardless
	// of arrival order, delay or a browser wall-clock adjustment.
	const nextA = frame(a, 1100, WALL + 9000, { decimal: 3 });
	f.publish([nextA, frame(b, 1100, WALL - 500, { decimal: 4 })]);
	series = toGraphSeries(f.source.getSnapshot());
	assert.deepEqual(series.map((entry) => entry.points.at(-1)?.timestamp), [1100, 1100]);
	assert.equal(series[0].points[1].timestamp - series[0].points[0].timestamp, 100);
	assert.equal(toTelemetryReadings(f.source.getSnapshot(), WALL + 10000)[0].age, "1s");

	// Replacing a declaration clears only its history, not its time origin.
	f.publish([nextA, frame(info("pressure-b"), 1100, WALL + 12000, { decimal: 5 })]);
	series = toGraphSeries(f.source.getSnapshot());
	assert.deepEqual(series.map((entry) => entry.points.length), [2, 1]);
	assert.equal(series[1].points[0].timestamp, 1100);
	stop();
});

test("preserves sub-millisecond publisher intervals and zero-time graph anchors", () => {
	const f = fixture();
	const declaration = info();
	const stop = f.source.subscribe(() => {});
	assert.equal(getLatestSampleTime(toGraphSeries(f.source.getSnapshot())), undefined);
	const initial = frame(declaration, 0, WALL, { decimal: 1 });
	f.publish([initial]);
	assert.equal(getLatestSampleTime(toGraphSeries(f.source.getSnapshot())), 0);
	f.publish([{
		...initial,
		sample: {
			...initial.sample!,
			data: { decimal: 2 },
			sourceTimestampNs: "125000",
			receivedAtMs: WALL + 100,
		},
	}]);
	const series = toGraphSeries(f.source.getSnapshot());
	assert.deepEqual(series[0].points.map((point) => point.timestamp), [0, 0.125]);
	assert.equal(getLatestSampleTime(series), 0.125);
	assert.equal(getLatestSampleTime([{ ...series[0], points: [{ timestamp: -5, value: 1 }] }]), -5);
	stop();
});

test("flattens nested groups, repeated names, escaped paths, enum zero and exact 64-bit values", () => {
	const state = new Enum();
	state.associate(0, "Zero");
	const declaration = {
		...info("tank/a"),
		type: DataTypes.Group,
		declaration: new Group()
			.add_value(
				new Group().add_value(I32.from(0)._unsafeUnwrap(), "x", DataTypes.I32),
				"a",
				DataTypes.Group,
			)
			.add_value(I32.from(0)._unsafeUnwrap(), "a/x", DataTypes.I32)
			.add_value(I32.from(0)._unsafeUnwrap(), "repeat", DataTypes.I32)
			.add_value(I32.from(0)._unsafeUnwrap(), "repeat", DataTypes.I32)
			.add_value(state, "state", DataTypes.Enum)
			.add_value(U64.from(0n)._unsafeUnwrap(), "counter", DataTypes.U64)
			.add_value(new Message(), "message", DataTypes.Message),
	};
	const fields = flattenGdtTopic(
		frame(declaration, 1, WALL, [
			[{ int: 1 }],
			{ int: 2 },
			{ int: 3 },
			{ int: 4 },
			{ variant: 0 },
			{ big: "18446744073709551615" },
			{ str: "ok" },
		]),
	);
	assert.equal(new Set(fields.map((field) => field.id)).size, 7);
	assert.deepEqual(
		fields.map((field) => field.value),
		[1, 2, 3, 4, "Zero", "18446744073709551615", "ok"],
	);
	assert.deepEqual(
		Array.from(fields.slice(0, 2), (field) => field.id),
		["gdt/tank~1a/a/x", "gdt/tank~1a/a~1x"],
	);
	assert.equal(fields[5].kind, "text");
});

test("inactive ADT branches are unavailable and graphs break across explicit gaps", () => {
	const f = fixture();
	const union = new ADT();
	union.associate(0, "reading", F32.from(0)._unsafeUnwrap(), DataTypes.F32);
	union.associate(1, "message", new Message(), DataTypes.Message);
	const declaration = {
		...info("union"),
		type: DataTypes.ADT,
		declaration: union,
	};
	const unsubscribe = f.source.subscribe(() => {});
	f.publish([frame(declaration, 1, WALL, { variant: 0, value: { decimal: 9 } })]);
	f.publish([
		frame(declaration, 2, WALL + 1, { variant: 1, value: { str: "offline" } }),
	]);
	const unavailable = f.source.getSnapshot();
	assert.equal(unavailable.channels[1].freshness?.availability, "unavailable");
	assert.equal(toTelemetryReadings(unavailable)[1].value, "—");
	assert.equal(toGraphSeries(unavailable)[0].points.length, 1);
	f.publish([frame(declaration, 3, WALL + 2, { variant: 0, value: { decimal: 10 } })]);
	const graph = toGraphSeries(f.source.getSnapshot())[0];
	assert.equal(graph.points.at(-1)?.breakBefore, true);
	assert.equal(splitGraphSegments(graph.points).length, 2);
	unsubscribe();
});

test("rejects older frames, bounds history, and resets on redeclaration", () => {
	const f = fixture("unix");
	const declaration = info();
	const unsubscribe = f.source.subscribe(() => {});
	f.publish([frame(declaration, WALL, WALL, { decimal: 1 })]);
	const before = f.source.getSnapshot();
	f.publish([frame(declaration, WALL - 100, WALL + 50, { decimal: 99 })]);
	assert.equal(f.source.getSnapshot(), before);
	for (let i = 1; i <= 10_000; i++)
		f.publish([frame(declaration, WALL + i, WALL + i, { decimal: i })]);
	const bounded = toGraphSeries(f.source.getSnapshot())[0].points;
	assert.equal(bounded.length, 10_000);
	assert.equal(bounded[0].timestamp, WALL + 1);
	f.publish([frame(declaration, WALL + 3_700_000, WALL + 3_700_000, { decimal: 8 })]);
	const afterLargeTimeGap = toGraphSeries(f.source.getSnapshot())[0].points;
	assert.equal(afterLargeTimeGap.length, 10_000);
	assert.equal(afterLargeTimeGap[0].timestamp, WALL + 2);
	f.publish([{ info: info(), sample: undefined }]);
	assert.equal(toGraphSeries(f.source.getSnapshot())[0].points.length, 0);
	f.publish([]);
	assert.deepEqual(f.source.getSnapshot().channels, []);
	unsubscribe();
});

/** In-memory transport delivers real GDT wire messages without a socket or stand. */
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
		return new Promise((resolve) => {
			this.receive = resolve;
		});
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
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

test("GDT integration filters local/writable topics and records only accepted remote samples", async () => {
	const transport = new FixtureTransport();
	const stream = new NetworkTopicStream(transport);
	const table = new GlobalDataTable(stream);
	const provider = createGdtDataSource(
		{
			getTopics: () => table.get_remote_read_topics(),
			subscribe(callback) {
				table.addEventListener(REMOTE_TOPIC_CHANGED, callback);
				return () => table.removeEventListener(REMOTE_TOPIC_CHANGED, callback);
			},
		},
		"monotonic",
	);
	const stop = provider.subscribe(() => {});
	try {
		table.initialize_topic(
			"local",
			TopicOpenMode.Read,
			DataTypes.F32,
			F32.from(1)._unsafeUnwrap(),
		);
		const declare = (name: string, mode: string) =>
			transport.push({
				name,
				type: "D",
				data: { name, mode, type: "F32", declaration: {} },
			});
		const update = (name: string, data: object, ts?: string) =>
			transport.push({ name, type: "U", data: { data, ts } });
		declare("remote", "R");
		declare("writable", "RW");
		await settle();
		assert.deepEqual(
			provider.getSnapshot().channels.map((channel) => channel.id),
			["gdt/remote"],
		);
		assert.equal(
			provider.getSnapshot().channels[0].freshness?.availability,
			"not-received",
		);
		update("remote", { decimal: 0 }, "1000000000");
		await settle();
		const accepted = provider.getSnapshot();
		assert.equal(toTelemetryReadings(accepted)[0].value, "0");
		assert.equal(
			table.get_remote_read_topics()[0].sample?.sourceTimestampNs,
			"1000000000",
		);
		update("remote", { decimal: 6 }); // missing timestamp
		update("remote", { decimal: "invalid" }, "2000000000");
		await settle();
		assert.equal(provider.getSnapshot(), accepted);
		update("remote", { decimal: 7 }, "2000000000");
		await settle();
		assert.deepEqual(
			toGraphSeries(provider.getSnapshot())[0].points.map((point) => point.value),
			[0, 7],
		);
		assert.equal(transport.writes, 0);
	} finally {
		stop();
		stream.stop();
		transport.push({});
	}
});

test("GDT decodes enum discriminant zero as a real state", () => {
	const enumeration = new Enum().associate(0, "zero");
	assert.equal(enumeration.network_deserialize_update({ variant: 0 }).isOk(), true);
	assert.equal(enumeration.get_active()?.name, "zero");
});

test("status metadata uses accepted declaration receipts, not individual fields or rejected older frames", () => {
	const f = fixture("monotonic", new Map([["pressure", 5000]]));
	const declaration = info();
	const stop = f.source.subscribe(() => {});
	f.publish([{ info: declaration, sample: undefined }]);
	assert.deepEqual(f.source.getSnapshot().feeds, [
		{ id: "pressure", lastReceivedAtMs: undefined, maxSilenceMs: 5000 },
	]);
	f.publish([frame(declaration, 20, WALL, { decimal: 42 })]);
	assert.equal(f.source.getSnapshot().feeds?.[0].lastReceivedAtMs, WALL);
	f.publish([frame(declaration, 10, WALL + 9000, { decimal: 43 })]);
	assert.equal(f.source.getSnapshot().feeds?.[0].lastReceivedAtMs, WALL);
	f.publish([{ info: info(), sample: undefined }]);
	assert.equal(f.source.getSnapshot().feeds?.[0].lastReceivedAtMs, undefined);
	f.publish([]);
	assert.deepEqual(f.source.getSnapshot().feeds, []);
	stop();
});


test("disconnect retires remote topics, keeps historical points, and resumes on a new declaration", async () => {
	const transport = new FixtureTransport();
	const stream = new NetworkTopicStream(transport);
	const table = new GlobalDataTable(stream);
	const provider = createGdtDataSource({
		getTopics: () => table.get_remote_read_topics(),
		subscribe(callback) {
			table.addEventListener(REMOTE_TOPIC_CHANGED, callback);
			return () => table.removeEventListener(REMOTE_TOPIC_CHANGED, callback);
		},
	}, "monotonic");
	const stop = provider.subscribe(() => {});
	const declare = () => transport.push({ name: "pressure", type: "D", data: {
		name: "pressure", mode: "R", type: "F32", declaration: {},
	} });
	const update = (value: number, ts: string) => transport.push({ name: "pressure", type: "U", data: { data: { decimal: value }, ts } });
	try {
		table.initialize_topic("local", TopicOpenMode.Read, DataTypes.F32,
			F32.from(1)._unsafeUnwrap(), Temporal.Now.instant());
		declare();
		update(10, "1000000000");
		await settle();
		assert.equal(toTelemetryReadings(provider.getSnapshot())[0].value, "10");
		transport.disconnect();
		await settle();
		assert.equal(table.get_remote_topic("pressure"), undefined);
		assert.equal(table.get_topic("pressure", TopicOpenMode.Read).isErr(), true);
		assert.equal(table.get_all_topics().has("pressure"), false);
		assert.equal(table.get_topic("local", TopicOpenMode.Read).isOk(), true);
		assert.equal(table.get_remote_read_topics()[0].disconnected, true);
		assert.equal(table.get_remote_read_topics()[0].sample, undefined);
		const disconnected = provider.getSnapshot();
		assert.equal(toTelemetryReadings(disconnected)[0].value, "—");
		assert.equal(disconnected.channels[0].freshness?.availability, "unavailable");
		assert.deepEqual(toGraphSeries(disconnected)[0].points.map(p => p.value), [10]);
		update(99, "2000000000"); // A declaration is required in the new session.
		await settle();
		assert.equal(provider.getSnapshot(), disconnected);
		declare();
		await settle();
		assert.equal(toTelemetryReadings(provider.getSnapshot())[0].value, "—");
		assert.equal(toGraphSeries(provider.getSnapshot())[0].points.length, 1);
		update(20, "3000000000");
		await settle();
		const points = toGraphSeries(provider.getSnapshot())[0].points;
		assert.deepEqual(points.map(p => p.value), [10, 20]);
		assert.equal(points[1].breakBefore, true);
		assert.equal(toTelemetryReadings(provider.getSnapshot())[0].value, "20");
		// A new publisher timeline cannot be merged with the old one.
		transport.disconnect();
		declare();
		update(30, "1000000");
		await settle();
		assert.deepEqual(toGraphSeries(provider.getSnapshot())[0].points.map(p => p.value), [30]);
		assert.equal(toTelemetryReadings(provider.getSnapshot())[0].value, "30");
		assert.equal(transport.writes, 0);
	} finally {
		stop();
		stream.stop();
		transport.disconnect();
	}
});
