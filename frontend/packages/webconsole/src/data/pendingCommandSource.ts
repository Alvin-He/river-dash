import { GDT, REMOTE_TOPIC_CHANGED } from "@river-dash/global-data-source";
import { uiController } from "../controller/demoController";
import { createMockPendingCommandSource } from "./mockPendingCommandSource";
import { createPendingCommandSource } from "./pendingCommandTracker";

/** Observe remote commands without opening a writer. */
export const pendingCommandSource = createPendingCommandSource(
	(name) => GDT.get_remote_topic(name),
	(refresh) => {
		GDT.addEventListener(REMOTE_TOPIC_CHANGED, refresh);
		return () => GDT.removeEventListener(REMOTE_TOPIC_CHANGED, refresh);
	},
);

/** Simulation has its own command ID namespace. */
export const mockPendingCommandSource = createMockPendingCommandSource(uiController);
