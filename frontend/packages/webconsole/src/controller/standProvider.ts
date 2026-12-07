import { NILE_STAND_REPORTS } from "./nileStandReports";
import { createGdtStandController, type LiveStandController } from "./liveStandController";
import { createDemoController } from "./demoController";
import { createDemoDataSource } from "../data/demoDataSource";
import { createLiveDataSource } from "../data/dashboardDataSource";
import { createMockPendingCommandSource } from "../data/mockPendingCommandSource";
import { createLivePendingCommandSource } from "../data/pendingCommandSource";
import { createLiveCommunicationLog } from "../data/communicationLogSource";
import type { PendingSnapshot } from "../data/pendingCommandTracker";
import type { DashboardDataSource } from "../data/types";
import { createLiveStatusSource, type StatusSnapshot } from "../data/statusSource";
import type { UIController } from "./UIController";
import type { StandSimulator } from "./MockStand";
import type { OperatorEventReader } from "./OperatorEventLog";

interface SnapshotSource<T> {
	getSnapshot(): T;
	subscribe(listener: () => void): () => void;
}

interface StandProviderBase {
	readonly dataSource: DashboardDataSource;
	readonly pending: SnapshotSource<PendingSnapshot>;
	readonly status: SnapshotSource<StatusSnapshot>;
	readonly eventLog: OperatorEventReader;
}

export type StandProvider = StandProviderBase & (
	| {
		readonly kind: "simulation";
		readonly controller: UIController;
		readonly simulator: StandSimulator;
	}
	| { readonly kind: "live"; readonly controller: LiveStandController }
);

/** A provider is selected once per page load; command sources never mix. */
export function createStandProvider(params: URLSearchParams): StandProvider {
	if (params.get("telemetrySource") !== "demo") {
		const status = createLiveStatusSource();
		return {
			kind: "live",
			controller: createGdtStandController(NILE_STAND_REPORTS),
			dataSource: createLiveDataSource(params),
			pending: createLivePendingCommandSource(),
			status,
			eventLog: createLiveCommunicationLog(status).log,
		};
	}

	const demo = createDemoController();
	const status: StatusSnapshot = {};
	return {
		kind: "simulation",
		...demo,
		dataSource: createDemoDataSource(),
		pending: createMockPendingCommandSource(demo.controller),
		status: {
			getSnapshot: () => status,
			subscribe: () => () => {},
		},
	};
}
