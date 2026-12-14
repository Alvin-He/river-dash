import { GDT, type GlobalDataTable } from "@river-dash/global-data-source";
import type { Transport } from "@river-dash/global-data-source/network_stream";
import { subscribeToGdtTopic } from "@river-dash/global-data-source/topic_subscription";
import {
	NILE_COMMAND_TOPIC,
	NILE_COMMAND_RESPONSE_TOPIC,
} from "../../config/nileTopics";
import {
	createPendingCommandSource,
	type PendingCommandTopicState,
} from "./pendingCommandTracker";

/** Serializes update. */
function serializeUpdate(data: unknown): unknown {
	if (data === null || typeof data !== "object") return data;
	const serialize = (data as { network_serialize_update?: unknown })
		.network_serialize_update;
	return typeof serialize === "function" ? serialize.call(data) : data;
}

/** Observe pending requests from the shared GDT topics in either provider. */
export function createGdtPendingCommandSource(
	table: GlobalDataTable<Transport> = GDT,
) {
	const states = new Map<string, PendingCommandTopicState>();
	return createPendingCommandSource(
		(name) => states.get(name),
		(refresh) => {
			const unsubscribers = [
				NILE_COMMAND_TOPIC,
				NILE_COMMAND_RESPONSE_TOPIC,
			].map((name) =>
				subscribeToGdtTopic(
					name,
					(state) => {
						if (state.status === "missing" || state.status === "disconnected") {
							states.delete(name);
						} else if (state.status === "declared") {
							states.set(name, { info: state.info });
						} else {
							states.set(name, {
								info: state.info,
								sample: { data: serializeUpdate(state.data) },
							});
						}
						refresh();
					},
					table,
				),
			);
			return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
		},
	);
}

/** Page-lifetime observer for the application's shared global GDT. */
export const pendingCommandSource = createGdtPendingCommandSource();
