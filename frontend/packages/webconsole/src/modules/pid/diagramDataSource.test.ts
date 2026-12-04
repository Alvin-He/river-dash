import assert from "node:assert/strict";
import { test } from "vitest";
import type { Reading } from "@de-nile/pid-viewer";
import type { DashboardDataSource, DataSnapshot } from "../../data/types";
import { createDiagramDataSource } from "./diagramDataSource";

function fixture() {
	let snapshot: DataSnapshot = { origin: "live", channels: [] };
	const listeners = new Set<() => void>();
	const source: DashboardDataSource = {
		getSnapshot: () => snapshot,
		subscribe(listener) {
			listeners.add(listener);
			return () => { listeners.delete(listener); };
		},
	};
	return {
		source,
		publish(channels: DataSnapshot["channels"]) {
			snapshot = { origin: "live", channels };
			for (const listener of listeners) listener();
		},
		count: () => listeners.size,
	};
}

test("uses exact channel IDs, supports enum labels, and never substitutes another channel", () => {
	const f = fixture();
	const received: Reading[] = [];
	const stop = createDiagramDataSource(f.source).subscribe("gdt/report/field", r => received.push(r));
	assert.equal(received.at(-1)?.status, "unavailable");
	f.publish([{ id: "gdt/other/field", kind: "text", unit: "", sample: { timestamp: 1, value: "Open" } }]);
	assert.equal(received.length, 1);
	const field = { id: "gdt/report/field", kind: "text" as const, unit: "", sample: { timestamp: 1, value: "Closed" } };
	f.publish([field]);
	assert.deepEqual(received.at(-1), { status: "available", value: "Closed", freshness: "unconfirmed" });
	f.publish([field]);
	assert.equal(received.length, 2);
	f.publish([{ ...field, sample: null }]);
	assert.equal(received.at(-1)?.status, "unavailable");
	stop();
	assert.equal(f.count(), 0);
	f.publish([field]);
	assert.equal(received.length, 3);
});

test("historical numeric points never become current diagram readings", () => {
	const f = fixture();
	const received: Reading[] = [];
	const stop = createDiagramDataSource(f.source).subscribe("gdt/pressure", r => received.push(r));
	const pressure = { id: "gdt/pressure", kind: "number" as const, unit: "", samples: [{ timestamp: 1, value: 0 }] };
	f.publish([{ ...pressure, available: true }]);
	assert.deepEqual(received.at(-1), { status: "available", value: 0, freshness: "unconfirmed" });
	f.publish([{ ...pressure, available: false }]);
	assert.equal(received.at(-1)?.status, "unavailable");
	stop();
});
