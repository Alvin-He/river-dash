import { describe, expect, it } from "vitest";
import { createStandProvider } from "./standProvider";

describe("stand provider selection", () => {
	it("uses simulation only when explicitly selected", () => {
		const provider = createStandProvider(new URLSearchParams("telemetrySource=demo"));
		if (provider.kind !== "simulation") throw new Error("Expected simulation");
		expect(provider.dataSource.getSnapshot().origin).toBe("demo");
		expect(provider.status.getSnapshot()).toEqual({});
		provider.simulator.setAutoProcessing(false);
		const id = provider.controller.requestMode("CHECKOUT");
		expect(provider.pending.getSnapshot().commands).toEqual([{ id, label: "Mode: Checkout" }]);
		provider.simulator.respondToPending(true);
		expect(provider.pending.getSnapshot().commands).toEqual([]);
		expect(provider.eventLog.snapshot().map((entry) => entry.kind)).toContain("REQUEST");
	});

	it("defaults to a read-only live controller, even without a stream", () => {
		const provider = createStandProvider(new URLSearchParams());
		expect(provider.kind).toBe("live");
		expect(provider.dataSource.getSnapshot().origin).toBe("live");
		expect(provider.dataSource.getSnapshot().channels).toEqual([]);
		expect(provider.pending.getSnapshot()).toEqual({ available: false, commands: [] });
		expect(provider.status.getSnapshot()).toEqual({});
		if (provider.kind !== "live") throw new Error("Expected live provider");
		expect(provider.controller.getSnapshot().classification).toBeNull();
		expect(provider.controller.getSnapshot().valves).toEqual([]);
		expect("requestValve" in provider.controller).toBe(false);
		expect("requestMode" in provider.controller).toBe(false);
		expect("requestFire" in provider.controller).toBe(false);
		expect("simulator" in provider).toBe(false);
		expect(provider.eventLog.snapshot()).toEqual([]);
	});
});
