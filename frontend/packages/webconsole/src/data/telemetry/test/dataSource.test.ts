import { afterEach, describe, expect, it, test, vi } from "vitest";
import { createDemoDataSource } from "../demoDataSource";
import { originLabel } from "../originLabel";
import type { DashboardDataSource, DataSnapshot } from "../types";
import { channelDisplayName } from "../types";
import { toTelemetryReadings } from "../../../modules/telemetry/toTelemetryReadings";
import { toGraphSeries } from "../../../modules/time-series-graph/toGraphSeries";

const timestamp = 1_800_000_000_000;
const snapshot: DataSnapshot = {
	origin: "live",
	channels: [
		{
			id: "pressure",
			kind: "number",
			unit: "psi",
			available: true,
			samples: [
				{ timestamp: timestamp - 100, value: 12.3456 },
				{ timestamp, value: 0 },
			],
		},
		{
			id: "valve",
			kind: "boolean",
			unit: "",
			sample: { timestamp, value: false },
		},
		{
			id: "mode",
			kind: "text",
			unit: "",
			sample: { timestamp, value: "SAFE" },
		},
		{
			id: "missing",
			kind: "number",
			unit: "kg",
			available: false,
			samples: [{ timestamp: timestamp - 100, value: 75 }],
		},
		{ id: "new", kind: "number", unit: "psi", available: false, samples: [] },
		{ id: "unknown", kind: "text", unit: "", sample: null },
	],
};

// A non-demo provider with no dependency on the simulated feed.
const externalSource: DashboardDataSource = {
	getSnapshot: () => snapshot,
	subscribe: () => () => {},
};

afterEach(() => vi.useRealTimers());

describe("data projections", () => {
	it("shows provider channel names without the GDT namespace", () => {
		const namespaced: DataSnapshot = {
			origin: "live",
			channels: [
				{
					id: "gdt/pressure/reading",
					kind: "number",
					unit: "psi",
					available: true,
					samples: [{ timestamp, value: 12 }],
				},
			],
		};
		expect(toTelemetryReadings(namespaced)[0].name).toBe("pressure/reading");
		expect(channelDisplayName("gdt/pressure/reading")).toBe("pressure/reading");
	});

	it("uses the same numeric value and original timestamps in both views", () => {
		const current = externalSource.getSnapshot();
		const readings = toTelemetryReadings(current);
		const series = toGraphSeries(current);
		expect(readings[0]).toEqual({
			name: "pressure",
			value: "0 psi",
			age: "—",
			canGraph: true,
		});
		expect(series[0].points).toEqual([
			{ timestamp: timestamp - 100, value: 12.3456 },
			{ timestamp, value: 0 },
		]);
		expect(series.map((item) => item.channel)).toEqual([
			"pressure",
			"missing",
			"new",
		]);
	});

	it("preserves false, text and missing values without fabricating data", () => {
		const readings = toTelemetryReadings(snapshot);
		expect(readings.map(({ value }) => value)).toEqual([
			"0 psi",
			"false",
			"SAFE",
			"— kg",
			"— psi",
			"—",
		]);
		expect(readings.map(({ canGraph }) => canGraph)).toEqual([
			true,
			false,
			false,
			true,
			true,
			false,
		]);
		expect(toGraphSeries(snapshot)[1].points).toEqual([
			{ timestamp: timestamp - 100, value: 75 },
		]);
		expect(toGraphSeries(snapshot)[2].points).toEqual([]);
	});

	it("supports changing channel lists, empty sources and explicit provenance", () => {
		const empty: DataSnapshot = { origin: "live", channels: [] };
		expect(toTelemetryReadings(empty)).toEqual([]);
		expect(toGraphSeries(empty)).toEqual([]);
		const replay: DataSnapshot = {
			origin: "replay",
			channels: [snapshot.channels[1]],
		};
		expect(toTelemetryReadings(replay).map(({ name }) => name)).toEqual([
			"valve",
		]);
		expect(toGraphSeries(replay)).toEqual([]);
		expect([
			originLabel("demo"),
			originLabel("live"),
			originLabel("replay"),
		]).toEqual(["Demo", "Stream", "Replay"]);
	});
});

describe("shared demo provider", () => {
	it("uses one bounded history and one timer for independent subscribers", () => {
		vi.useFakeTimers();
		vi.setSystemTime(timestamp);
		const source = createDemoDataSource();
		const before = source.getSnapshot();
		const listener = vi.fn();
		const first = source.subscribe(listener);
		const second = source.subscribe(listener);
		expect(source.getSnapshot()).toBe(before);
		expect(vi.getTimerCount()).toBe(1);
		vi.advanceTimersByTime(1000);
		const current = source.getSnapshot();
		expect(listener).toHaveBeenCalledTimes(2);
		expect(current).not.toBe(before);
		expect(
			toGraphSeries(current).every(
				(series) =>
					series.points.length === 10_000 &&
					series.points.at(-1)?.timestamp === timestamp + 1000,
			),
		).toBe(true);
		expect(toGraphSeries(before)[0].points.at(-1)?.timestamp).toBe(timestamp);
		const readings = toTelemetryReadings(current);
		for (const series of toGraphSeries(current)) {
			expect(readings.find((item) => item.name === series.channel)?.value).toBe(
				`${series.points.at(-1)?.value.toFixed(1)} ${series.unit}`,
			);
		}
		first();
		first(); // Unsubscribe is idempotent.
		vi.advanceTimersByTime(1000);
		expect(listener).toHaveBeenCalledTimes(3);
		second();
		expect(vi.getTimerCount()).toBe(0);
		const stopped = source.getSnapshot();
		vi.advanceTimersByTime(5000);
		expect(source.getSnapshot()).toBe(stopped);
		const resumed = source.subscribe(listener);
		vi.advanceTimersByTime(1000);
		expect(listener).toHaveBeenCalledTimes(4);
		expect(source.getSnapshot()).not.toBe(stopped);
		resumed();
	});

	it("does not start a timer or fabricate samples before subscription", () => {
		vi.useFakeTimers();
		vi.setSystemTime(timestamp);
		const source = createDemoDataSource();
		vi.advanceTimersByTime(5000);
		const initial = source.getSnapshot();
		expect(vi.getTimerCount()).toBe(0);
		expect(toGraphSeries(initial)[0].points.at(-1)?.timestamp).toBe(
			timestamp + 5000,
		);
	});
});

test("demo status metadata identifies its known simulated update schedule", () => {
	vi.useFakeTimers();
	vi.setSystemTime(timestamp);
	const source = createDemoDataSource();
	const stop = source.subscribe(() => {});
	expect(source.getSnapshot().feeds).toEqual([
		{ id: "Demo telemetry", lastReceivedAtMs: timestamp, maxSilenceMs: 5000 },
	]);
	vi.advanceTimersByTime(1000);
	expect(source.getSnapshot().feeds?.[0].lastReceivedAtMs).toBe(
		timestamp + 1000,
	);
	stop();
});
