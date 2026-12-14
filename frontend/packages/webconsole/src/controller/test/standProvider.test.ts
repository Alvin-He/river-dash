import { describe, expect, it } from "vitest";
import { GDT } from "@river-dash/global-data-source";
import { DASHBOARD_ORIGIN } from "../../contracts/dashboardProvider";
import { createStandProvider } from "../standProvider";

// The Node test environment uses TransportNothing, so no stand is contacted.
describe("viewer stand provider", () => {
	it("does not initialize writable topics, a controller, or a simulator", () => {
		const topicsBefore = Array.from(GDT.get_all_topics().keys());
		const provider = createStandProvider({ role: "viewer", kind: "live" });
		try {
			expect(provider.role).toBe("viewer");
			expect(provider.kind).toBe("live");
			expect(provider.origin).toBe(DASHBOARD_ORIGIN.Live);
			expect(provider).not.toHaveProperty("dataSource");
			expect(provider.controller).toBeUndefined();
			expect(provider.simulator).toBeUndefined();
			expect(Array.from(GDT.get_all_topics().keys())).toEqual(topicsBefore);
		} finally {
			provider.dispose();
		}
	});
});
