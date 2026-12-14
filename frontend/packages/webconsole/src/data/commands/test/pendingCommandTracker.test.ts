import {
	ADT,
	Enum,
	Group,
	Message,
	U32,
} from "@river-dash/global-data-source/types";
import { describe, expect, it } from "vitest";
import {
	NILE_COMMAND_TOPIC,
	NILE_COMMAND_RESPONSE_TOPIC,
} from "../../../protocol/nileTopics";
import { createPendingCommandSource } from "../pendingCommandTracker";
import {
	parseCommandRequest,
	terminalResponseId,
} from "../../../protocol/commandMessages";
import { GDT_VALVE_REPORTS } from "../../../protocol/gdtStandTopics";

const request = (id: string, variant = 0, value: object = { int: 0 }) => [
	{ str: id },
	{ variant, value },
];
const response = (id: string, code = 200) => [
	{ str: id },
	{ int: code },
	{ str: "response" },
];

function fixture() {
	const topics = new Map<
		string,
		{ info: { type: string; mode: string }; sample?: { data: unknown } }
	>();
	const events = new Set<() => void>();
	const emit = () => {
		for (const callback of events) callback();
	};
	const source = createPendingCommandSource(
		(name) => topics.get(name),
		(callback) => {
			events.add(callback);
			return () => {
				events.delete(callback);
			};
		},
	);
	function declare(name: string, mode: string, type = "Group") {
		topics.set(name, { info: { type, mode } });
		emit();
	}
	function ready() {
		declare(NILE_COMMAND_TOPIC, "RW");
		declare(NILE_COMMAND_RESPONSE_TOPIC, "R");
	}
	function update(name: string, data: unknown) {
		const topic = topics.get(name)!;
		topics.set(name, { ...topic, sample: { data } });
		emit();
	}
	return {
		source,
		declare,
		ready,
		update,
		emit,
		ids: () => source.getSnapshot().commands.map((c) => c.id),
	};
}

describe("pending command observation", () => {
	it("decodes actual NILE request and response Group payloads", () => {
		const action = new Enum();
		action.associate(-7, "Open").associate(11, "Closed");
		const commands = new ADT();
		commands
			.associate(14, "Safe", U32.from(0)._unsafeUnwrap(), U32.TYPE)
			.associate(27, GDT_VALVE_REPORTS.OR, action, Enum.TYPE)
			.associate(2, GDT_VALVE_REPORTS.FP, action, Enum.TYPE)
			.associate(60, GDT_VALVE_REPORTS.OP, action, Enum.TYPE)
			.associate(9, "Ping", new Message(""), Message.TYPE);
		const declaration = new Group()
			.add_value(new Message(""), "id", Message.TYPE)
			.add_value(commands, "command", ADT.TYPE);
		expect(parseCommandRequest(request("a", 14), declaration)).toEqual({
			id: "a",
			label: "Safe",
		});
		expect(
			parseCommandRequest(request("b", 27, { variant: 11 }), declaration),
		).toEqual({ id: "b", label: "Oxidizer run: Close" });
		expect(
			parseCommandRequest(request("c", 2, { variant: -7 }), declaration),
		).toEqual({ id: "c", label: "Fuel pressure: Open" });
		expect(
			parseCommandRequest(request("ping", 9, { str: "" }), declaration),
		).toEqual({ id: "ping", label: "Ping" });
		expect(parseCommandRequest(request("unknown", 7))).toEqual({
			id: "unknown",
			label: "Command variant 7",
		});
		expect(terminalResponseId(response("b", 502))).toBe("b");
	});
	it("starts unavailable, then tracks multiple identical requests independently", () => {
		const f = fixture();
		expect(f.source.getSnapshot()).toEqual({ available: false, commands: [] });
		f.ready();
		expect(f.source.getSnapshot()).toEqual({ available: true, commands: [] });
		f.update(NILE_COMMAND_TOPIC, request("a"));
		f.update(NILE_COMMAND_TOPIC, request("b"));
		expect(f.ids()).toEqual(["a", "b"]);
		f.update(NILE_COMMAND_RESPONSE_TOPIC, response("b"));
		expect(f.ids()).toEqual(["a"]);
		f.update(NILE_COMMAND_RESPONSE_TOPIC, response("a", 400));
		expect(f.ids()).toEqual([]);
	});
	it("ignores duplicate echoes, even after a terminal response", () => {
		const f = fixture();
		f.ready();
		f.update(NILE_COMMAND_TOPIC, request("a"));
		const before = f.source.getSnapshot();
		f.emit();
		expect(f.source.getSnapshot()).toBe(before);
		f.update(NILE_COMMAND_TOPIC, request("a"));
		expect(f.source.getSnapshot()).toBe(before);
		f.update(NILE_COMMAND_RESPONSE_TOPIC, response("a"));
		f.update(NILE_COMMAND_TOPIC, request("a"));
		f.update(NILE_COMMAND_RESPONSE_TOPIC, response("a"));
		expect(f.ids()).toEqual([]);
	});
	it("does not resurrect requests if a response was observed first", () => {
		const f = fixture();
		f.ready();
		f.update(NILE_COMMAND_RESPONSE_TOPIC, response("a"));
		f.update(NILE_COMMAND_TOPIC, request("a"));
		f.update(NILE_COMMAND_TOPIC, request("b"));
		expect(f.ids()).toEqual(["b"]);
	});
	it("ignores informational and malformed responses and unrelated IDs", () => {
		const f = fixture();
		f.ready();
		f.update(NILE_COMMAND_TOPIC, request("a"));
		for (const data of [
			response("a", 100),
			response("a", 999),
			response("other"),
			[{ str: "a" }, { int: 200 }],
			[{ str: "a" }, { int: "200" }, { str: "bad" }],
		]) {
			f.update(NILE_COMMAND_RESPONSE_TOPIC, data);
			expect(f.ids()).toEqual(["a"]);
		}
		f.update(NILE_COMMAND_TOPIC, [{ str: "" }, { variant: 1 }]);
		expect(f.ids()).toEqual(["a"]);
	});
	it("tracks without UI subscribers and survives topic redeclarations", () => {
		const f = fixture();
		f.ready();
		let notifications = 0;
		const unsubscribe = f.source.subscribe(() => {
			notifications++;
		});
		f.update(NILE_COMMAND_TOPIC, request("a"));
		unsubscribe();
		f.update(NILE_COMMAND_TOPIC, request("b"));
		f.declare(NILE_COMMAND_TOPIC, "RW");
		f.declare(NILE_COMMAND_RESPONSE_TOPIC, "R");
		f.update(NILE_COMMAND_RESPONSE_TOPIC, response("a"));
		expect(notifications).toBe(1);
		expect(f.ids()).toEqual(["b"]);
	});
	it("does not treat an invalid topic declaration as an available queue", () => {
		const f = fixture();
		f.ready();
		f.update(NILE_COMMAND_TOPIC, request("a"));
		f.declare(NILE_COMMAND_RESPONSE_TOPIC, "RW");
		f.update(NILE_COMMAND_RESPONSE_TOPIC, response("a"));
		expect(f.source.getSnapshot().available).toBe(false);
		expect(f.ids()).toEqual(["a"]);
	});
});
