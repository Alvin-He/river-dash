import type { GlobalDataTable } from "@river-dash/global-data-source";
import type { Topic } from "@river-dash/global-data-source/topic/topic";
import type { Transport } from "@river-dash/global-data-source/network_stream";
import type { Any } from "@river-dash/global-data-source/types/types";
import { Temporal } from "temporal-polyfill";

/** Opens a v2 topic by name, regardless of whether its value is local or remote. */
export function openTopic(
	table: GlobalDataTable<Transport>,
	name: string,
): Topic | undefined {
	const result = table.get_topic(name);
	return result.isOk() ? result.value : undefined;
}

/** Reads the current typed value of a declared topic. */
export function readTopic(
	table: GlobalDataTable<Transport>,
	name: string,
): Any | undefined {
	return openTopic(table, name)?.get_data_reference();
}

/** Replaces a topic value and uses v2 notification propagation. */
export function publishTopic(topic: Topic, value: Any): void {
	const current = topic.get_data_reference();
	if (current.TYPE !== value.TYPE)
		throw new Error(`Cannot publish ${value.TYPE} to a ${current.TYPE} topic.`);
	const update = current.network_deserialize_update(
		value.network_serialize_update(),
	);
	if (update.isErr()) throw new Error(update.error);
	const previous = topic.get_last_update_time();
	const now = Temporal.Now.instant();
	const timestamp =
		previous && Temporal.Instant.compare(now, previous) <= 0
			? previous.add({ nanoseconds: 1 })
			: now;
	const result = topic.notify_ts(timestamp);
	if (result.isErr()) throw new Error(result.error);
}
