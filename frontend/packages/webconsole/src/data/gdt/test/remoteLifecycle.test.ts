import assert from "node:assert/strict";
import { test } from "vitest";
import { GlobalDataTable } from "@river-dash/global-data-source";
import {
	NetworkTopicStream,
	TransportNothing,
} from "@river-dash/global-data-source/network_stream";
import { F32 } from "@river-dash/global-data-source/types/types";
import { Temporal } from "temporal-polyfill";
import { createDiagramDataSource } from "../../../modules/pid/diagramDataSource";
import type { Reading } from "@de-nile/pid-viewer";
import { publishTopic } from "../topicAccess";

test("P&ID observes values through v2 topic timestamps and update propagation", () => {
	const table = new GlobalDataTable(
		new NetworkTopicStream(new TransportNothing()),
	);
	table.create_topic(
		"pressure",
		true,
		F32.from(12)._unsafeUnwrap(),
		Temporal.Now.instant(),
	);
	const source = createDiagramDataSource(table);
	const readings: Reading[] = [];
	const stop = source.subscribe("pressure", (reading) =>
		readings.push(reading),
	);
	try {
		assert.equal(readings.at(-1)?.status, "available");
		const topic = table.get_topic("pressure")._unsafeUnwrap();
		publishTopic(topic, F32.from(13)._unsafeUnwrap());
		const latest = readings.at(-1);
		assert.equal(latest?.status, "available");
		assert.equal(latest?.status === "available" ? latest.value : undefined, 13);
		assert.equal(
			latest?.status === "available" ? latest.freshness : undefined,
			"unconfirmed",
		);
	} finally {
		stop();
		table.dispose();
	}
});
