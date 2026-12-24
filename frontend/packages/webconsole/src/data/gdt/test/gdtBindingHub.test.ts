import { afterEach, describe, expect, test, vi } from "vitest";
import { GlobalDataTable } from "@river-dash/global-data-source";
import {
	NetworkTopicStream,
	TransportNothing,
} from "@river-dash/global-data-source/network_stream";
import { EventTopicUpdate } from "@river-dash/global-data-source/topic/topic";
import {
	F32,
	Record as GdtRecord,
} from "@river-dash/global-data-source/types/types";
import { Temporal } from "temporal-polyfill";
import { GDT_VALUE_STATUS } from "../../../config/gdtEnums";
import { createGdtBindingHub } from "../gdtBindingHub";
import { schemaFromDeclaration, type GdtTopicBinding } from "../gdtBinding";
import { publishTopic } from "../topicAccess";

const tables: GlobalDataTable<TransportNothing>[] = [];

function createTable() {
	const table = new GlobalDataTable(
		new NetworkTopicStream(new TransportNothing()),
	);
	tables.push(table);
	return table;
}

afterEach(() => {
	for (const table of tables.splice(0)) table.dispose();
	vi.restoreAllMocks();
});

describe("GDT v2 binding hub", () => {
	test("shares one v2 topic handle and resolves selected fields on notify", () => {
		const table = createTable();
		const data = new GdtRecord()
			.add_value(F32.from(101.25)._unsafeUnwrap(), "Pressure")
			.add_value(F32.from(293.5)._unsafeUnwrap(), "Temperature");
		table.create_topic("sensors", true, data, Temporal.Now.instant());
		const schema = schemaFromDeclaration(data);
		const bindings: GdtTopicBinding[] = [
			{
				topicName: "sensors",
				fieldPath: [{ kind: "field", index: 0 }],
				manualSchema: schema,
				unit: "kPa",
			},
			{
				topicName: "sensors",
				fieldPath: [{ kind: "field", index: 1 }],
				manualSchema: schema,
				unit: "K",
			},
		];
		const receivedAtMs = 1_700_000_000_123;
		vi.spyOn(Date, "now").mockReturnValue(receivedAtMs);
		const first = vi.fn();
		const second = vi.fn();
		const hub = createGdtBindingHub(table);
		const stopFirst = hub.subscribeBinding(bindings[0]!, first);
		const stopSecond = hub.subscribeBinding(bindings[1]!, second);
		try {
			expect(first.mock.lastCall?.[1]).toMatchObject({
				status: GDT_VALUE_STATUS.Ready,
				field: { value: 101.25 },
			});
			expect(second.mock.lastCall?.[1]).toMatchObject({
				status: GDT_VALUE_STATUS.Ready,
				field: { value: 293.5 },
			});
			expect(first.mock.lastCall?.[2]).toBe(receivedAtMs);

			const topic = table.get_topic("sensors")._unsafeUnwrap();
			const onUpdate = vi.fn();
			topic.addEventListener(EventTopicUpdate.TYPE, onUpdate);
			const next = new GdtRecord()
				.add_value(F32.from(102.5)._unsafeUnwrap(), "Pressure")
				.add_value(F32.from(294.5)._unsafeUnwrap(), "Temperature");
			publishTopic(topic, next);
			expect(onUpdate).toHaveBeenCalledOnce();
			expect(first.mock.lastCall?.[1]).toMatchObject({
				field: { value: 102.5 },
			});
		} finally {
			stopFirst();
			stopSecond();
		}
	});

	test("reports unavailable until a named topic has its first timestamped update", async () => {
		const table = createTable();
		const states: string[] = [];
		const hub = createGdtBindingHub(table);
		const stop = hub.subscribeTopic("waiting-topic", (state) =>
			states.push(state.status),
		);
		try {
			expect(states).toEqual(["unavailable"]);
			table.create_topic("waiting-topic", true, F32.from(1)._unsafeUnwrap());
			const topic = table.get_topic("waiting-topic")._unsafeUnwrap();
			topic.notify();
			await new Promise((resolve) => setTimeout(resolve, 275));
			expect(states.at(-1)).toBe("ready");
		} finally {
			stop();
		}
	});
});
