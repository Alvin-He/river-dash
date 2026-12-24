import { describe, expect, it } from "vitest";
import { GDT } from "@river-dash/global-data-source";
import { DASHBOARD_ORIGIN } from "../../contracts/dashboardProvider";
import { createStandProvider } from "../standProvider";

// The Node test environment uses TransportNothing, so no stand is contacted.
describe("live stand provider", () => {
	it("creates the command-capable controller without a simulator", () => {
		const provider = createStandProvider({ kind: "live" });
		try {
			expect(provider.kind).toBe("live");
			expect(provider.origin).toBe(DASHBOARD_ORIGIN.Live);
			expect(provider.controller).toBeDefined();
			expect(provider.simulator).toBeUndefined();
		} finally {
			provider.dispose();
		}
	});
});
