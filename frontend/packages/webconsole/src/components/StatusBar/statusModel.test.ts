import { describe, it, expect } from "vitest";
import { parseBackendLog, parseStandStatus, currentStatus, messageString, pendingSummary } from "./statusModel";

describe("backend status model", () => {
	it("parses exact NILE error and critical strings", () => {
		expect(parseBackendLog("         123456µs [ERR] <(127.0.0.1:1234) Intake> Sensor read failed\n")).toMatchObject({ severity: "ERROR", timestampMicros: "123456", message: "Sensor read failed" });
		expect(parseBackendLog("42µs [CRT] <Stand> Example\n")).toMatchObject({ severity: "CRITICAL", tag: "Stand" });
	});
	it("ignores routine messages and misleading embedded markers", () => {
		for (const raw of ["3µs [WRN] <Stand> [CRT] text", "4µs [INF] <Stand> [ERR] text", "[ERR] invalid", "", "3µs [DBG] <Stand> test"]) expect(parseBackendLog(raw)).toBeUndefined();
	});
	it("distinguishes explicit false from no connection report", () => {
		const status = parseStandStatus('{"connected":false}');
		expect(status).toEqual({ connected: false });
		expect(currentStatus(status, 10, 11)).toEqual(status);
		expect(currentStatus(status, 10, 5010)).toBeUndefined();
		expect(currentStatus(status, undefined, 11)).toBeUndefined();
		expect(currentStatus(status, 10, 9)).toBeUndefined();
	});
	it("ignores unrelated fields and rejects invalid connection reports", () => {
		expect(parseStandStatus('{"connected":true,"pendingCommands":[{"id":"a","label":"Example request"}]}')).toEqual({ connected: true });
		for (const raw of ["{}", '{"connected":"Y"}', "null", "invalid"]) expect(parseStandStatus(raw)).toBeUndefined();
	});
	it("extracts only a valid wire Message string", () => {
		expect(messageString({ str: "hello" })).toBe("hello");
		expect(messageString({ str: 1 })).toBeUndefined();
		expect(messageString(null)).toBeUndefined();
	});
});

describe("operator-facing pending summary", () => {
	const simulated = [{ id: "same", label: "Oxidizer fill: Open" }];
	const live = [{ id: "same", label: "Fuel run: Close" }];
	it("does not imply live availability in simulation-only operation", () => {
		expect(pendingSummary([], { available: false, commands: [] })).toBe("None (simulation)");
		expect(pendingSummary(simulated, { available: false, commands: [] })).toBe("1 · Oxidizer fill: Open (simulated)");
	});
	it("preserves live observation scope and identifies mixed command sources", () => {
		expect(pendingSummary([], { available: true, commands: [] })).toBe("None observed");
		expect(pendingSummary([], { available: true, commands: live })).toBe("1 · Fuel run: Close");
		expect(pendingSummary(simulated, { available: true, commands: live })).toBe("2 · Oxidizer fill: Open (simulated), Fuel run: Close (live)");
	});
	it("retains pending live commands when declarations become unavailable", () => {
		expect(pendingSummary([], { available: false, commands: live })).toBe("1 · Fuel run: Close · Live updates unavailable");
	});
});
