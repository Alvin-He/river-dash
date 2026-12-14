import { afterEach, describe, expect, it, vi } from "vitest";
import { GlobalDataTable } from "@river-dash/global-data-source";
import {
	NetworkTopicStream,
	TransportNothing,
} from "@river-dash/global-data-source/network_stream";
import { createDemoGdtProvider } from "../../data/gdt/demoGdtProvider";
import { OperatorEventLog } from "../OperatorEventLog";
import { createGdtStandController } from "../gdtStandController";
import { GdtDemoStand } from "../simulators/GdtDemoStand";
import { DEMO_STAND_AUTO_STEP_DELAY_MS } from "../../config/demoStand";

afterEach(() => vi.useRealTimers());

/** Builds a local-only GDT Demo lifecycle fixture without a network connection. */
function setup() {
	const table = new GlobalDataTable(
		new NetworkTopicStream(new TransportNothing()),
	);
	const demo = createDemoGdtProvider(table);
	const log = new OperatorEventLog();
	const controller = createGdtStandController(table, log, "demo");
	const stand = new GdtDemoStand(table, false);
	stand.reportMode("CHECKOUT");
	return {
		controller,
		log,
		stand,
		dispose() {
			controller.dispose();
			stand.dispose();
			demo.dispose();
		},
	};
}

describe("GDT Demo simulator lifecycle (local table only)", () => {
	it("keeps acceptance and the later report as separate publications", () => {
		const { controller, log, stand, dispose } = setup();
		try {
			stand.reportValve("OF", "CLOSED");
			const id = controller.requestValve("OF", "OPEN");
			expect(controller.getValveStates()?.OF).toBe("CLOSED");
			expect(stand.respondToPending(true)).toMatchObject({
				id,
				accepted: true,
			});
			expect(controller.getCommandHistory()[0].status).toBe("ACCEPTED");
			expect(controller.getValveStates()?.OF).toBe("CLOSED");
			stand.publishAcceptedValveReport();
			expect(controller.getValveStates()?.OF).toBe("OPEN");
			expect(controller.getCommandHistory()[0].status).toBe("REPORTED");
			expect(
				log
					.snapshot()
					.filter((event) => event.commandId === id)
					.reverse()
					.map(({ kind }) => kind),
			).toEqual(["REQUEST", "RESPONSE", "REPORT"]);
		} finally {
			dispose();
		}
	});

	it("revalidates a queued Fire request after the reported mode changes", () => {
		const { controller, stand, dispose } = setup();
		try {
			stand.reportMode("PRESSURIZATION_FIRE");
			const id = controller.requestFire({
				burn_time_micros: 1_000_000,
				ignition_offset_micros: 0,
				propellants_offset_micros: 0,
			});
			stand.reportMode("SAFE");
			expect(stand.respondToPending(true)).toMatchObject({
				id,
				accepted: false,
			});
			expect(controller.getCommandHistory()[0].status).toBe("REJECTED");
		} finally {
			dispose();
		}
	});

	it("retains SAFE request priority and emits one terminal response per request", () => {
		const { controller, stand, dispose } = setup();
		try {
			stand.reportValve("OF", "CLOSED");
			const valveId = controller.requestValve("OF", "OPEN");
			const safeId = controller.requestMode("SAFE");
			expect(stand.respondToPending(true)).toMatchObject({
				id: safeId,
				accepted: true,
			});
			expect(controller.getReportedMode()).toBe("CHECKOUT");
			expect(stand.respondToPending(true)).toMatchObject({
				id: valveId,
				accepted: true,
			});
			stand.publishAcceptedModeReport();
			expect(controller.getReportedMode()).toBe("SAFE");
		} finally {
			dispose();
		}
	});

	it("automatic SAFE clears previously accepted work before it reports", () => {
		vi.useFakeTimers();
		const table = new GlobalDataTable(
			new NetworkTopicStream(new TransportNothing()),
		);
		const demo = createDemoGdtProvider(table);
		const controller = createGdtStandController(
			table,
			new OperatorEventLog(),
			"demo",
		);
		const stand = new GdtDemoStand(table, true);
		try {
			stand.reportMode("CHECKOUT");
			stand.reportValve("OF", "CLOSED");
			const valveId = controller.requestValve("OF", "OPEN");
			const safeId = controller.requestMode("SAFE");
			vi.advanceTimersByTime(DEMO_STAND_AUTO_STEP_DELAY_MS);
			expect(
				controller.getCommandHistory().find(({ id }) => id === safeId)?.status,
			).toBe("ACCEPTED");
			expect(
				controller.getCommandHistory().find(({ id }) => id === valveId)?.status,
			).toBe("REJECTED");
			expect(stand.getAcceptedValveReports()).toEqual([]);
			expect(stand.getAcceptedModeReports()).toEqual([
				{ id: safeId, mode: "SAFE" },
			]);
			expect(controller.getReportedMode()).toBe("CHECKOUT");
			vi.advanceTimersByTime(DEMO_STAND_AUTO_STEP_DELAY_MS);
			expect(controller.getReportedMode()).toBe("SAFE");
		} finally {
			controller.dispose();
			stand.dispose();
			demo.dispose();
		}
	});

	it("keeps the reserved Replay and Boolean variants unchanged", async () => {
		const { DASHBOARD_ORIGIN } =
			await import("../../contracts/dashboardProvider");
		const { GDT_FIELD_KIND } = await import("../../data/gdt/gdtFieldTypes");
		expect(DASHBOARD_ORIGIN.Replay).toBe("replay");
		expect(GDT_FIELD_KIND.Boolean).toBe("boolean");
	});
});
