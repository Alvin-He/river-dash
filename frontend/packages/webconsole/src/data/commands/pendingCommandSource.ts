import { GDT, type GlobalDataTable } from "@river-dash/global-data-source";
import type { Transport } from "@river-dash/global-data-source/network_stream";
import {
	NILE_COMMAND_TOPIC,
	NILE_COMMAND_RESPONSE_TOPIC,
} from "../../protocol/nileTopics";
import {
	createPendingCommandSource,
	type PendingCommandTopicState,
} from "./pendingCommandTracker";
import { subscribeTopic } from "../gdt/topicSubscription";

/** Serializes a GDT update into the wire-compatible shape used by decoders. */
function serializeUpdate(data: unknown): unknown {
	if (data === null || typeof data !== "object") return data;
	const serialize = (data as { network_serialize_update?: unknown })
		.network_serialize_update;
	return typeof serialize === "function" ? serialize.call(data) : data;
}

/** Observe pending requests from the shared GDT topics in either provider. */
export function createGdtPendingCommandSource(
	table: GlobalDataTable<Transport> = GDT,
): ReturnType<typeof createPendingCommandSource> {
	const states = new Map<string, PendingCommandTopicState>();
	return createPendingCommandSource(
		(name) => states.get(name),
		(refresh) => {
			const unsubscribers = [NILE_COMMAND_TOPIC, NILE_COMMAND_RESPONSE_TOPIC]
				.flatMap((name) => {
					const result = table.get_topic(name);
					if (result.isErr()) return [];
					const topic = result.value;
					const update = () => {
						const timestamp = topic.get_last_update_time();
						if (timestamp) {
							const data = topic.get_data_reference();
							states.set(name, {
								declaration: data,
								data: serializeUpdate(data),
								timestamp: timestamp.toString(),
							});
						} else states.delete(name);
						refresh();
					};
					const unsubscribe = subscribeTopic(topic, update);
					update();
					return [unsubscribe];
				});
			return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
		},
	);
}

/** Page-lifetime observer for the application's shared global GDT. */
export const pendingCommandSource = createGdtPendingCommandSource();
