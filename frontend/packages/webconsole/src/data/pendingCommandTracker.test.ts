import { describe, expect, it } from "vitest";
import { ADT, Enum, Group, U32, DataTypes } from "@river-dash/global-data-source/types";
import { COMMAND_TOPIC, RESPONSE_TOPIC, createPendingCommandSource, parseCommandRequest, terminalResponseId } from "./pendingCommandTracker";

const request = (id: string, variant = 0, value: object = { int: 0 }) => [{ str: id }, { variant, value }];
const response = (id: string, code = 200) => [{ str: id }, { int: code }, { str: "response" }];

function fixture() {
	const topics = new Map<string, { info: { type: string; mode: string }; sample?: { data: unknown } }>();
	const events = new Set<() => void>();
	const emit = () => { for (const callback of events) callback(); };
	const source = createPendingCommandSource((name) => topics.get(name), (callback) => {
		events.add(callback);
		return () => { events.delete(callback); };
	});
	function declare(name: string, mode: string, type = "Group") {
		topics.set(name, { info: { type, mode } });
		emit();
	}
	function ready() { declare(COMMAND_TOPIC, "RW"); declare(RESPONSE_TOPIC, "R"); }
	function update(name: string, data: unknown) {
		const topic = topics.get(name)!;
		topics.set(name, { ...topic, sample: { data } });
		emit();
	}
	return { source, declare, ready, update, emit, ids: () => source.getSnapshot().commands.map((c) => c.id) };
}

describe("pending command observation", () => {
	it("decodes request labels from declared variants and correlates terminal replies", () => {
		const action = new Enum();
		action.associate(-7, "Open");
		action.associate(9, "Closed");
		const commands = new ADT();
		commands.associate(14, "Safe", U32.from(0)._unsafeUnwrap(), DataTypes.U32);
		commands.associate(27, "Valve_Ox_Run", action, DataTypes.Enum);
		commands.associate(2, "Valve_Ox_Pressure", action, DataTypes.Enum);
		const declaration = new Group();
		declaration.add_value(commands, "command", DataTypes.ADT);
		expect(parseCommandRequest(request("a", 14), declaration)).toEqual({ id: "a", label: "Safe" });
		expect(parseCommandRequest(request("b", 27, { variant: 9 }), declaration)).toEqual({ id: "b", label: "Oxidizer run: Close" });
		expect(parseCommandRequest(request("c", 2, { variant: -7 }), declaration)?.label).toContain("ambiguous");
		expect(parseCommandRequest(request("d", 7, { variant: 1 }))).toEqual({ id: "d", label: "Command variant 7" });
		expect(terminalResponseId(response("b", 502))).toBe("b");
	});
	it("starts unavailable, then tracks multiple identical requests independently", () => {
		const f = fixture();
		expect(f.source.getSnapshot()).toEqual({ available: false, commands: [] });
		f.ready();
		expect(f.source.getSnapshot()).toEqual({ available: true, commands: [] });
		f.update(COMMAND_TOPIC, request("a"));
		f.update(COMMAND_TOPIC, request("b"));
		expect(f.ids()).toEqual(["a", "b"]);
		f.update(RESPONSE_TOPIC, response("b"));
		expect(f.ids()).toEqual(["a"]);
		f.update(RESPONSE_TOPIC, response("a", 400));
		expect(f.ids()).toEqual([]);
	});
	it("ignores duplicate echoes, even after a terminal response", () => {
		const f = fixture(); f.ready();
		f.update(COMMAND_TOPIC, request("a"));
		const before = f.source.getSnapshot();
		f.emit();
		expect(f.source.getSnapshot()).toBe(before);
		f.update(COMMAND_TOPIC, request("a"));
		expect(f.source.getSnapshot()).toBe(before);
		f.update(RESPONSE_TOPIC, response("a"));
		f.update(COMMAND_TOPIC, request("a"));
		f.update(RESPONSE_TOPIC, response("a"));
		expect(f.ids()).toEqual([]);
	});
	it("does not resurrect requests if a response was observed first", () => {
		const f = fixture(); f.ready();
		f.update(RESPONSE_TOPIC, response("a"));
		f.update(COMMAND_TOPIC, request("a"));
		f.update(COMMAND_TOPIC, request("b"));
		expect(f.ids()).toEqual(["b"]);
	});
	it("ignores informational and malformed responses and unrelated IDs", () => {
		const f = fixture(); f.ready();
		f.update(COMMAND_TOPIC, request("a"));
		for (const data of [response("a", 100), response("a", 999), response("other"), [{ str: "a" }, { int: 200 }], [{ str: "a" }, { int: "200" }, { str: "bad" }]]) {
			f.update(RESPONSE_TOPIC, data);
			expect(f.ids()).toEqual(["a"]);
		}
		f.update(COMMAND_TOPIC, [{ str: "" }, { variant: 1 }]);
		expect(f.ids()).toEqual(["a"]);
	});
	it("tracks without UI subscribers and survives topic redeclarations", () => {
		const f = fixture(); f.ready();
		let notifications = 0;
		const unsubscribe = f.source.subscribe(() => { notifications++; });
		f.update(COMMAND_TOPIC, request("a"));
		unsubscribe();
		f.update(COMMAND_TOPIC, request("b"));
		f.declare(COMMAND_TOPIC, "RW");
		f.declare(RESPONSE_TOPIC, "R");
		f.update(RESPONSE_TOPIC, response("a"));
		expect(notifications).toBe(1);
		expect(f.ids()).toEqual(["b"]);
	});
	it("does not treat an invalid topic declaration as an available queue", () => {
		const f = fixture(); f.ready();
		f.update(COMMAND_TOPIC, request("a"));
		f.declare(RESPONSE_TOPIC, "RW");
		f.update(RESPONSE_TOPIC, response("a"));
		expect(f.source.getSnapshot().available).toBe(false);
		expect(f.ids()).toEqual(["a"]);
	});
});
