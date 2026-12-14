import { describe, expect, it } from "vitest";
import { localStreamEnabled } from "../global_data_table.ts";

const local = {
	hostname: "localhost",
	port: "5173",
	protocol: "http:",
	search: "",
};

describe("default stream selection", () => {
	it("opens the existing local read-only stream by default and accepts legacy live URLs", () => {
		expect(localStreamEnabled(local)).toBe(true);
		expect(
			localStreamEnabled({
				...local,
				hostname: "127.0.0.1",
				port: "4173",
				search: "?telemetrySource=gdt&experimentalStream=1",
			}),
		).toBe(true);
	});

	it("ignores the removed source-selection parameter but respects explicit offline mode", () => {
		expect(
			localStreamEnabled({
				...local,
				search: "?telemetrySource=demo&experimentalStream=1",
			}),
		).toBe(true);
		expect(
			localStreamEnabled({ ...local, search: "?experimentalStream=0" }),
		).toBe(false);
	});

	it("preserves the local operator endpoint restrictions", () => {
		expect(localStreamEnabled({ ...local, hostname: "192.168.1.10" })).toBe(
			false,
		);
		expect(localStreamEnabled({ ...local, protocol: "https:" })).toBe(false);
		expect(localStreamEnabled({ ...local, port: "4174" })).toBe(false);
	});
});
