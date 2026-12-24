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

function topicBinding(topic_alias = "stand/telemetry") {
	return {
		topic_alias,
		unit: "kPa",
		topic: undefined,
	};
}

afterEach(() => vi.unstubAllGlobals());

describe("Telemetry display topic selections", () => {
	it("adds one whole topic by default", () => {
		const settings = addTelemetryTopic(
			{ rows: [] },
			topicBinding(),
			(() => {
				let nextId = 0;
				return () => `row-${++nextId}`;
			})(),
		);
		expect(settings.rows).toHaveLength(1);
		expect(settings.rows[0]?.visible).toBe(true);
	});

	it("adds multiple topics as independent rows", () => {
		const createId = (() => {
			let nextId = 0;
			return () => `row-${++nextId}`;
		})();
		const firstTopic = addTelemetryTopic(
			{ rows: [] },
			topicBinding("topic-a"),
			createId,
		);
		const secondTopic = addTelemetryTopic(
			firstTopic,
			topicBinding("topic-b"),
			createId,
		);
		expect(secondTopic.rows.map(({ binding }) => binding.topic_alias)).toEqual(["topic-a", "topic-b"]);
	});

	it("keeps explicitly hidden rows hidden and can show them without re-adding", () => {
		const original = addTelemetryTopic(
			{ rows: [] },
			topicBinding(),
			() => "row",
		);
		const hidden = setTelemetryRowVisibility(original, "row", false);
		expect(hidden.rows[0]?.visible).toBe(false);
		expect(
			setTelemetryRowVisibility(hidden, "row", true).rows[0]?.visible,
		).toBe(true);
		expect(original.rows[0]?.visible).toBe(true);
	});

	it("avoids duplicate rows when the same topic is added again", () => {
		const first = addTelemetryTopic(
			{ rows: [] },
			topicBinding(),
			(() => {
				let nextId = 0;
				return () => `row-${++nextId}`;
			})(),
		);
		const second = addTelemetryTopic(
			first,
			topicBinding(),
			() => "unexpected",
		);
		expect(second.rows).toHaveLength(1);
	});

	it("removes an individual topic", () => {
		const settings = addTelemetryTopic(
			{ rows: [] },
			topicBinding(),
			(() => {
				let nextId = 0;
				return () => `row-${++nextId}`;
			})(),
		);
		expect(removeTelemetryRow(settings, "row-1").rows).toEqual([]);
	});

	it("sanitizes stored rows and defaults missing visibility to shown", () => {
		const parsed = parseTelemetrySettings({
			rows: [
				{ id: "valid", binding: topicBinding() },
				{ id: "bad", visible: false, binding: { topic_alias: "" } },
			],
		});
		expect(parsed.rows).toHaveLength(1);
		expect(parsed.rows[0]?.visible).toBe(true);
		expect(parseTelemetrySettings({ rows: "bad" })).toEqual({
			rows: [],
		});
	});

	it("round-trips independent JSON settings in local storage", () => {
		const memory = new Map<string, string>();
		vi.stubGlobal("localStorage", {
			getItem: (key: string) => memory.get(key) ?? null,
			setItem: (key: string, value: string) => memory.set(key, value),
		});
		const settings = addTelemetryTopic(
			{ rows: [] },
			topicBinding(),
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
		expect(readTelemetrySettings()).toEqual({ rows: [] });
		expect(() => writeTelemetrySettings({ rows: [] })).not.toThrow();
	});
});
