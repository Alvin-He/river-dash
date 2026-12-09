import { describe, expect, test, vi } from "vitest";
import {
	GlobalDataTable,
	REMOTE_STREAM_DISCONNECTED,
} from "../global_data_table.ts";
import { NetworkTopicStream, TransportNothing, type Transport } from "../network_stream.ts";
import { TopicOpenMode, DataTypes } from "../literals.ts";
import { F32 } from "../types.ts";
import {
	getGdtTopicCatalog,
	subscribeToGdtTopic,
	subscribeToGdtTopicCatalog,
} from "../topic_subscription.ts";

function createTable() {
	return new GlobalDataTable<Transport>(
		new NetworkTopicStream(new TransportNothing()),
	);
}

describe("subscribeToGdtTopic", () => {
	test("lists all declared topics and notifies catalog subscribers", () => {
		const table = createTable();
		const catalogSizes: number[] = [];
		const unsubscribe = subscribeToGdtTopicCatalog(
			(topics) => catalogSizes.push(topics.length),
			table,
		);

		table.initialize_topic(
			"local-topic",
			TopicOpenMode.Read,
			DataTypes.F32,
			F32.from(0)._unsafeUnwrap(),
		);
		expect(getGdtTopicCatalog(table).map(({ name }) => name)).toEqual([
			"local-topic",
		]);
		expect(catalogSizes).toEqual([0, 1]);
		unsubscribe();
	});

	test("reports missing, then subscribes when a topic is declared", () => {
		const table = createTable();
		const states: string[] = [];
		const unsubscribe = subscribeToGdtTopic(
			"pressure",
			(state) => states.push(state.status),
			table,
		);

		expect(states).toEqual(["missing"]);
		table.initialize_topic(
			"pressure",
			TopicOpenMode.ReadWriteMany,
			DataTypes.F32,
			F32.from(1.5)._unsafeUnwrap(),
			Temporal.Now.instant(),
		);
		expect(states).toEqual(["missing", "ready"]);

		unsubscribe();
	});

	test("reports declared-but-uninitialized and rebinds when initialized", () => {
		const table = createTable();
		const states: string[] = [];
		const unsubscribe = subscribeToGdtTopic(
			"late-topic",
			(state) => states.push(state.status),
			table,
		);

		table.initialize_topic(
			"late-topic",
			TopicOpenMode.Read,
			DataTypes.F32,
			F32.from(0)._unsafeUnwrap(),
		);
		expect(states).toEqual(["missing", "declared"]);

		table.initialize_topic(
			"late-topic",
			TopicOpenMode.ReadWriteMany,
			DataTypes.F32,
			F32.from(2)._unsafeUnwrap(),
			Temporal.Now.instant(),
		);
		expect(states).toEqual(["missing", "declared", "ready"]);
		unsubscribe();
	});

	test("reports disconnect and resumes on the next topic update", () => {
		const table = createTable();
		const states: string[] = [];
		const unsubscribe = subscribeToGdtTopic(
			"live-topic",
			(state) => states.push(state.status),
			table,
		);
		const writer = table.initialize_topic(
			"live-topic",
			TopicOpenMode.ReadWriteMany,
			DataTypes.F32,
			F32.from(1)._unsafeUnwrap(),
			Temporal.Now.instant(),
		);

		table.dispatchEvent(new Event(REMOTE_STREAM_DISCONNECTED));
		writer.write_data(F32.from(3)._unsafeUnwrap());
		expect(states).toEqual(["missing", "ready", "disconnected", "ready"]);
		unsubscribe();
	});

	test("cleanup prevents further callbacks", () => {
		const table = createTable();
		const onChange = vi.fn();
		const unsubscribe = subscribeToGdtTopic("later", onChange, table);
		unsubscribe();
		table.initialize_topic(
			"later",
			TopicOpenMode.ReadWriteMany,
			DataTypes.F32,
			F32.from(1)._unsafeUnwrap(),
			Temporal.Now.instant(),
		);
		expect(onChange).toHaveBeenCalledOnce();
	});
});
