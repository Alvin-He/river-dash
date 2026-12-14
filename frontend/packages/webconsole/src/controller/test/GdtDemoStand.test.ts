import { afterEach, describe, expect, it, vi } from "vitest";
import { GlobalDataTable } from "@river-dash/global-data-source";
import {
	NetworkTopicStream,
	TransportNothing,
} from "@river-dash/global-data-source/network_stream";
import { createDemoGdtProvider } from "../../data/gdt/demoGdtProvider";
import { createGdtPendingCommandSource } from "../../data/commands/pendingCommandSource";
import { createGdtStandController } from "../gdtStandController";
import { GdtDemoStand } from "../simulators/GdtDemoStand";
import { OperatorEventLog } from "../OperatorEventLog";
import { VALVES } from "../topics";

describe("GDT-backed demo stand", () => {
	afterEach(() => vi.useRealTimers());

	it("uses backend topic names and carries simulated commands through GDT reports", () => {
		vi.useFakeTimers();
		const table = new GlobalDataTable(
			new NetworkTopicStream(new TransportNothing()),
		);
		const demo = createDemoGdtProvider(table);
		const events = new OperatorEventLog();
		const controller = createGdtStandController(table, events, "demo");
		const simulator = new GdtDemoStand(table, false);
		const pending = createGdtPendingCommandSource(table);
		try {
			expect(demo.dataSource.getSnapshot()).toBe(demo.dataSource.getSnapshot());
			expect(controller.getReportedMode()).toBe("SAFE");
			expect(controller.getValveStates()).toEqual(
				Object.fromEntries(VALVES.map(({ id }) => [id, "UNKNOWN"])),
			);

			controller.requestMode("CHECKOUT");
			expect(controller.getReportedMode()).toBe("CHECKOUT");
			expect(controller.getCommandActivity()).toEqual([]);

			const id = controller.requestValve("OF", "OPEN");
			expect(pending.getSnapshot()).toMatchObject({
				available: true,
				commands: [{ id, label: "Oxidizer fill: Open" }],
			});
			expect(simulator.getPendingRequests()).toEqual([
				expect.objectContaining({
					id,
					kind: "VALVE",
					valve: "OF",
					target: "OPEN",
				}),
			]);
			expect(controller.getValveStates()?.OF).toBe("UNKNOWN");
			expect(simulator.respondToPending(true)).toMatchObject({
				id,
				accepted: true,
			});
			expect(pending.getSnapshot().commands).toEqual([]);
			expect(controller.getCommandHistory()[0]).toMatchObject({
				id,
				status: "ACCEPTED",
			});
			expect(controller.getValveStates()?.OF).toBe("UNKNOWN");
			simulator.publishAcceptedValveReport();
			expect(controller.getValveStates()?.OF).toBe("OPEN");
			expect(controller.getCommandHistory()[0]).toMatchObject({
				id,
				status: "REPORTED",
			});
		} finally {
			pending.dispose();
			controller.dispose();
			simulator.dispose();
			demo.dispose();
		}
	});
});
