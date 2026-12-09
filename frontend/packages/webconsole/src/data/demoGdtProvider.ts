import type { GlobalDataTable, RemoteTopicState } from "@river-dash/global-data-source";
import type { Transport } from "@river-dash/global-data-source/network_stream";
import { TopicOpenMode } from "@river-dash/global-data-source/literals";
import { EventTopicUpdate, TopicRead } from "@river-dash/global-data-source/topic";
import { DataTypes, F32 } from "@river-dash/global-data-source/types";
import { Temporal } from "temporal-polyfill";
import { createGdtDataSource } from "./gdtDataSource";

/** Stable demo sequence seed. Change explicitly when a different demo is desired. */
export const DEMO_TELEMETRY_SEED = 238271;
export const DEMO_TELEMETRY_PERIOD_MS = 500;

const FEEDS = [
	{ name: "Demo/ChamberPressure", label: "Chamber Pressure", base: 1.2, range: 0.08 },
	{ name: "Demo/FuelPressure", label: "Fuel Pressure", base: 2.4, range: 0.12 },
	{ name: "Demo/OxidizerPressure", label: "Oxidizer Pressure", base: 2.1, range: 0.1 },
	{ name: "Demo/Temperature", label: "Temperature", base: 293, range: 1.5 },
] as const;

function seededRandom(seed: number): () => number {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) | 0;
		let value = Math.imul(state ^ (state >>> 15), 1 | state);
		value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
		return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
	};
}

/**
 * Demo telemetry is ordinary local GDT data. Its values come from a seeded
 * sequence, so a given seed produces the same progression on every run.
 */
export function createDemoGdtProvider(table: GlobalDataTable<Transport>) {
	const random = seededRandom(DEMO_TELEMETRY_SEED);
	const writers = FEEDS.map((feed) => {
		const existing = table.get_topic(feed.name, TopicOpenMode.ReadWriteMany);
		if (existing.isOk()) return existing._unsafeUnwrap();
		const initial = F32.from(feed.base)._unsafeUnwrap();
		return table.initialize_topic(
			feed.name,
			TopicOpenMode.ReadWriteMany,
			DataTypes.F32,
			initial,
			Temporal.Instant.fromEpochMilliseconds(Date.now()),
			TopicOpenMode.Read,
		);
	});
	const readers = FEEDS.map((feed) =>
		table.get_topic(feed.name, TopicOpenMode.Read)._unsafeUnwrap() as TopicRead<F32>,
	);

	const reader = {
		getTopics: (): readonly RemoteTopicState[] => FEEDS.flatMap((feed, index) => {
			const info = table.get_all_topics().get(feed.name);
			if (!info) return [];
			const topic = readers[index];
			const value = topic.read_data();
			return [{
				info,
				sample: {
					data: value.network_serialize_update(),
					sourceTimestampMs: topic.get_last_update_time().epochMilliseconds,
					sourceTimestampNs: topic.get_last_update_time().epochNanoseconds.toString(),
					receivedAtMs: Date.now(),
				},
			}];
		}),
		subscribe: (onChange: () => void) => {
			const handler = () => onChange();
			for (const topic of readers) topic.addEventListener(EventTopicUpdate.TYPE, handler);
			return () => {
				for (const topic of readers) topic.removeEventListener(EventTopicUpdate.TYPE, handler);
			};
		},
	};
	const dataSource = createGdtDataSource(reader, "unix", new Map(), "demo");
	const timer = window.setInterval(() => {
		for (const [index, feed] of FEEDS.entries()) {
			const value = F32.from(feed.base + (random() * 2 - 1) * feed.range)._unsafeUnwrap();
			writers[index].write_data(value);
		}
	}, DEMO_TELEMETRY_PERIOD_MS);

	return {
		table,
		dataSource,
		dispose() {
			window.clearInterval(timer);
		},
	};
}
