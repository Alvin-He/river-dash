import { describe, it, expect } from "vitest";
import {
	parseConnectionReport,
	standConnection,
	pendingSummary,
} from "./statusModel";
import {
	parseBackendLog,
	messageString,
} from "../../data/commands/nileMessages";

describe("backend status model", () => {
	it("parses exact NILE error and critical strings", () => {
		expect(
			parseBackendLog(
				"         123456µs [ERR] <(127.0.0.1:1234) Intake> Sensor read failed\n",
			),
		).toMatchObject({
			severity: "ERROR",
			timestampMicros: "123456",
			message: "Sensor read failed",
		});
		expect(parseBackendLog("42µs [CRT] <Stand> Example\n")).toMatchObject({
			severity: "CRITICAL",
			tag: "Stand",
		});
	});
	it("ignores routine messages and misleading embedded markers", () => {
		for (const raw of [
			"3µs [WRN] <Stand> [CRT] text",
			"4µs [INF] <Stand> [ERR] text",
			"[ERR] invalid",
			"",
			"3µs [DBG] <Stand> test",
		])
			expect(parseBackendLog(raw)).toBeUndefined();
	});
	it("decodes only the backend U32 connection values", () => {
		expect(parseConnectionReport({ int: 0 })).toBe(false);
		expect(parseConnectionReport({ int: 1 })).toBe(true);
		for (const data of [
			undefined,
			null,
			{},
			{ int: 2 },
			{ int: -1 },
			{ int: "1" },
			{ int: true },
			{ str: "1" },
		]) {
			expect(parseConnectionReport(data)).toBeUndefined();
		}
	});
	it("requires both clients to report success and never guesses missing reports", () => {
		expect(standConnection(true, true)).toBe(true);
		expect(standConnection(true, false)).toBe(false);
		expect(standConnection(false, true)).toBe(false);
		expect(standConnection(false, false)).toBe(false);
		expect(standConnection(false, undefined)).toBe(false);
		expect(standConnection(undefined, false)).toBe(false);
		expect(standConnection(true, undefined)).toBeUndefined();
		expect(standConnection(undefined, true)).toBeUndefined();
		expect(standConnection(undefined, undefined)).toBeUndefined();
	});
	it("extracts only a valid wire Message string", () => {
		expect(messageString({ str: "hello" })).toBe("hello");
		expect(messageString({ str: 1 })).toBeUndefined();
		expect(messageString(null)).toBeUndefined();
	});
});

describe("operator-facing pending summary", () => {
	const pending = [{ id: "same", label: "Oxidizer fill: Open" }];
	it("labels the shared GDT snapshot according to the selected provider", () => {
		expect(pendingSummary({ available: false, commands: [] }, "demo")).toBe(
			"Unavailable (simulation)",
		);
		expect(pendingSummary({ available: false, commands: [] }, "live")).toBe(
			"Unavailable (live)",
		);
		expect(pendingSummary({ available: true, commands: [] }, "demo")).toBe(
			"None observed",
		);
		expect(pendingSummary({ available: true, commands: pending }, "demo")).toBe(
			"1 · Oxidizer fill: Open",
		);
	});
	it("retains pending commands when declarations become unavailable", () => {
		expect(
			pendingSummary({ available: false, commands: pending }, "live"),
		).toBe("1 · Oxidizer fill: Open · Live updates unavailable");
		expect(
			pendingSummary({ available: false, commands: pending }, "demo"),
		).toBe("1 · Oxidizer fill: Open · Simulation updates unavailable");
	});
});
