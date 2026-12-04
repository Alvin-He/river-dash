import { GDT, REMOTE_TOPIC_CHANGED } from "@river-dash/global-data-source";
import { createPendingCommandSource } from "./pendingCommandTracker";

/** Observe remote commands without opening a writer. */
export function createLivePendingCommandSource() {
	return createPendingCommandSource(
		(name) => GDT.get_remote_topic(name),
		(refresh) => {
			GDT.addEventListener(REMOTE_TOPIC_CHANGED, refresh);
			return () => GDT.removeEventListener(REMOTE_TOPIC_CHANGED, refresh);
		},
	);
}
