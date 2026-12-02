import assert from "node:assert/strict";
import { test } from "vitest";
import type { DataSnapshot, TelemetryFeed } from "../../data/types";
import type { OperatorEvent } from "../../controller/OperatorEventLog";
import {
	formatAge,
	relevantEvents,
	statusSeverity,
	summarizeTelemetry,
} from "./statusModel";

const snapshot = (
	feeds: TelemetryFeed[],
	origin: DataSnapshot["origin"] = "live",
): DataSnapshot => ({ origin, channels: [], feeds });
const event = (
	kind: OperatorEvent["kind"],
	severity: OperatorEvent["severity"],
	commandId?: string,
): OperatorEvent => ({
	id: 1,
	kind,
	severity,
	message: "fixture",
	occurredAt: "2026-01-01T00:00:00Z",
	commandId,
});

test("silence crosses configured topic limit without another frame and recovers on receipt", () => {
	const data = snapshot([
		{ id: "periodic", lastReceivedAtMs: 1000, maxSilenceMs: 5000 },
	]);
	assert.equal(summarizeTelemetry(data, 5999).stale, 0);
	assert.equal(summarizeTelemetry(data, 6000).stale, 1);
	assert.equal(
		summarizeTelemetry(
			snapshot([
				{ id: "periodic", lastReceivedAtMs: 6000, maxSilenceMs: 5000 },
			]),
			6001,
		).stale,
		0,
	);
});

test("unverified/event-driven feeds and replay do not become stale alarms", () => {
	const mixed = snapshot([
		{ id: "event", lastReceivedAtMs: 1 },
		{ id: "pending", maxSilenceMs: 50 },
		{ id: "invalid", lastReceivedAtMs: 1, maxSilenceMs: -1 },
	]);
	const result = summarizeTelemetry(mixed, 10000);
	assert.equal(result.stale, 0);
	assert.equal(result.unmonitored, 2);
	assert.equal(result.waiting, 1);
	assert.equal(result.oldestAgeMs, 9999);
	assert.equal(
		summarizeTelemetry(
			snapshot(
				[{ id: "recorded", lastReceivedAtMs: 1, maxSilenceMs: 10 }],
				"replay",
			),
			10000,
		).stale,
		0,
	);
});

test("missing feed metadata and invalid or backwards receipt time are not fresh or stale", () => {
	assert.equal(
		summarizeTelemetry({ origin: "live", channels: [] }, 100).feeds.length,
		0,
	);
	const data = snapshot([
		{ id: "clock", lastReceivedAtMs: 200, maxSilenceMs: 5 },
		{ id: "invalid", lastReceivedAtMs: NaN, maxSilenceMs: 5 },
	]);
	const result = summarizeTelemetry(data, 100);
	assert.equal(result.unknown, 2);
	assert.equal(result.stale, 0);
	assert.equal(result.oldestAgeMs, undefined);
	assert.equal(formatAge(undefined), "—");
	assert.equal(formatAge(0), "<1s");
	assert.equal(formatAge(5000), "5s");
});

test("routine reports do not replace command feedback and correlated reports remain visible", () => {
	const request = event("REQUEST", "info", "demo-1");
	const response = event("RESPONSE", "error", "demo-1");
	const correlated = event("REPORT", "info", "demo-1");
	const warning = event("REPORT", "warning");
	assert.deepEqual(
		relevantEvents([
			event("REPORT", "info"),
			correlated,
			warning,
			response,
			request,
		]),
		[correlated, warning, response, request],
	);
	assert.equal(statusSeverity(2, response), "error");
	assert.equal(statusSeverity(2, request), "warning");
	assert.equal(statusSeverity(0, warning), "warning");
	assert.equal(statusSeverity(0, request), "info");
	assert.equal(statusSeverity(0, request, "Local console error"), "error");
});
