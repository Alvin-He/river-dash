import { afterEach, describe, expect, it, vi } from "vitest";
import {
	TELEMETRY_SETTINGS_KEY,
	addTelemetryTopic,
	parseTelemetrySettings,
	readTelemetrySettings,
	removeTelemetryRow,
	setTelemetryRowVisibility,
	writeTelemetrySettings,
} from "./telemetrySettings";

function topicBinding(fieldCount: number, topicName = "stand/telemetry") {
	return {
		topicName,
		fieldPath: [],
		manualSchema: {
			kind: "group" as const,
			fields: Array.from({ length: fieldCount }, (_, index) => ({
				name: `Field ${index + 1}`,
				schema: { kind: "number-sized" as const },
			})),
		},
		unit: "kPa",
	};
}

afterEach(() => vi.unstubAllGlobals());

describe("Telemetry display topic selections", () => {
	it("shows every scalar field by default", () => {
		const settings = addTelemetryTopic(
			{ rows: [] },
			topicBinding(7),
			(() => {
				let nextId = 0;
				return () => `row-${++nextId}`;
			})(),
		);
		expect(settings.rows).toHaveLength(7);
		expect(settings.rows.map(({ visible }) => visible)).toEqual(
			Array(7).fill(true),
		);
	});

	it("shows every field across multiple topics by default", () => {
		const createId = (() => {
			let nextId = 0;
			return () => `row-${++nextId}`;
		})();
		const firstTopic = addTelemetryTopic(
			{ rows: [] },
			topicBinding(4, "topic-a"),
			createId,
		);
		const secondTopic = addTelemetryTopic(
			firstTopic,
			topicBinding(3, "topic-b"),
			createId,
		);
		expect(secondTopic.rows.map(({ visible }) => visible)).toEqual(
			Array(7).fill(true),
		);
	});

	it("keeps explicitly hidden rows hidden and can show them without re-adding", () => {
		const original = addTelemetryTopic(
			{ rows: [] },
			topicBinding(2),
			() => "row",
		);
		const hidden = setTelemetryRowVisibility(original, "row", false);
		expect(hidden.rows[0]?.visible).toBe(false);
		expect(
			setTelemetryRowVisibility(hidden, "row", true).rows[0]?.visible,
		).toBe(true);
		expect(original.rows[0]?.visible).toBe(true);
	});

	it("avoids duplicate fields when the same topic is added again", () => {
		const first = addTelemetryTopic(
			{ rows: [] },
			topicBinding(2),
			(() => {
				let nextId = 0;
				return () => `row-${++nextId}`;
			})(),
		);
		const second = addTelemetryTopic(
			first,
			topicBinding(2),
			() => "unexpected",
		);
		expect(second.rows).toHaveLength(2);
	});

	it("removes an individual field", () => {
		const settings = addTelemetryTopic(
			{ rows: [] },
			topicBinding(2),
			(() => {
				let nextId = 0;
				return () => `row-${++nextId}`;
			})(),
		);
		expect(
			removeTelemetryRow(settings, "row-1").rows.map(({ id }) => id),
		).toEqual(["row-2"]);
	});

	it("sanitizes stored rows and defaults missing visibility to shown", () => {
		const parsed = parseTelemetrySettings({
			rows: [
				{ id: "valid", binding: topicBinding(1) },
				{ id: "bad", visible: false, binding: { topicName: "" } },
			],
		});
		expect(parsed.rows).toHaveLength(1);
		expect(parsed.rows[0]?.visible).toBe(true);
		expect(parseTelemetrySettings({ rows: "bad" })).toEqual({
			rows: [],
			autoDiscover: true,
		});
	});

	it("round-trips independent JSON settings in local storage", () => {
		const memory = new Map<string, string>();
		vi.stubGlobal("localStorage", {
			getItem: (key: string) => memory.get(key) ?? null,
			setItem: (key: string, value: string) => memory.set(key, value),
		});
		const settings = addTelemetryTopic(
			{ rows: [], autoDiscover: false },
			topicBinding(2),
			(() => {
				let nextId = 0;
				return () => `row-${++nextId}`;
			})(),
		);
		writeTelemetrySettings(settings);
		expect(memory.has(TELEMETRY_SETTINGS_KEY)).toBe(true);
		expect(readTelemetrySettings()).toEqual(settings);
	});

	it("continues to work if localStorage is blocked", () => {
		vi.stubGlobal("localStorage", {
			getItem: () => {
				throw new Error("blocked");
			},
			setItem: () => {
				throw new Error("blocked");
			},
		});
		expect(readTelemetrySettings()).toEqual({ rows: [], autoDiscover: true });
		expect(() => writeTelemetrySettings({ rows: [] })).not.toThrow();
	});
});
