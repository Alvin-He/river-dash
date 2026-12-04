import { describe, expect, it } from "vitest";
import { MockStand } from "../controller/MockStand";
import { MockTopicStore } from "../controller/MockTopicStore";
import { OperatorEventLog } from "../controller/OperatorEventLog";
import { TopicUIController } from "../controller/UIController";
import { createMockPendingCommandSource } from "./mockPendingCommandSource";

function setup() {
	const topics = new MockTopicStore();
	const controller = new TopicUIController(topics, topics, new OperatorEventLog());
	const stand = new MockStand(topics, { autoProcess: false });
	stand.reportMode("CHECKOUT");
	const source = createMockPendingCommandSource(controller);
	return { controller, stand, source, dispose: () => { source.dispose(); stand.dispose(); } };
}

describe("mock pending status with actual simulator and controller", () => {
	it("tracks open and close by ID until accepted or rejected, not until state report", () => {
		const { controller, stand, source, dispose } = setup();
		try {
			const open = controller.requestValve("OF", "OPEN");
			const close = controller.requestValve("OF", "CLOSED");
			expect(source.getSnapshot().commands).toEqual([{ id: open, label: "Oxidizer fill: Open" }, { id: close, label: "Oxidizer fill: Close" }]);
			stand.reportValve("OF", "OPEN");
			expect(source.getSnapshot().commands.length).toBe(2);
			stand.respondToPending(true);
			expect(source.getSnapshot().commands).toEqual([{ id: close, label: "Oxidizer fill: Close" }]);
			expect(stand.getAcceptedValveReports().length).toBe(1);
			stand.publishAcceptedValveReport();
			expect(source.getSnapshot().commands.length).toBe(1);
			stand.respondToPending(false);
			expect(source.getSnapshot().commands).toEqual([]);
		} finally { dispose(); }
	});
	it("tracks mode changes with no view subscriber and retains stable snapshots", () => {
		const { controller, stand, source, dispose } = setup();
		try {
			let notifications = 0;
			const unsubscribe = source.subscribe(() => { notifications++; });
			const id = controller.requestMode("SAFE");
			expect(notifications).toBe(1);
			const current = source.getSnapshot().commands;
			expect(current).toEqual([{ id, label: "Mode: Safe" }]);
			stand.reportMode("SAFE");
			expect(source.getSnapshot().commands).toBe(current);
			unsubscribe();
			stand.respondToPending(true);
			expect(source.getSnapshot().commands).toEqual([]);
			expect(stand.getAcceptedModeReports().length).toBe(1);
			expect(notifications).toBe(1);
		} finally { dispose(); }
	});
	it("keeps same-name requests independent and handles SAFE priority responses", () => {
		const { controller, stand, source, dispose } = setup();
		try {
			const first = controller.requestValve("OV", "OPEN");
			const second = controller.requestValve("OV", "OPEN");
			const safe = controller.requestMode("SAFE");
			expect(source.getSnapshot().commands.map((c) => c.id)).toEqual([first, second, safe]);
			stand.respondToPending(false);
			expect(source.getSnapshot().commands.map((c) => c.id)).toEqual([first, second]);
			stand.respondToPending(false);
			expect(source.getSnapshot().commands.map((c) => c.id)).toEqual([second]);
		} finally { dispose(); }
	});
});
