import {
	GDT,
	setGlobalTransport,
	createDefaultTransport,
} from "@river-dash/global-data-source";
import { TransportNothing } from "@river-dash/global-data-source/network_stream";
import { createDashboardDataSource } from "../data/telemetry/dashboardDataSource";
import { createDemoGdtProvider } from "../data/gdt/demoGdtProvider";
import { createCommunicationLog } from "../data/status/communicationLogSource";
import type { StandProviderSelection } from "../data/providers/providerReload";
import type { DashboardDataSource } from "../data/telemetry/types";
import { statusSource } from "../data/status/statusSource";
import { createGdtStandController } from "./gdtStandController";
import { GdtDemoStand } from "./simulators/GdtDemoStand";
import { OperatorEventLog, type OperatorEventReader } from "./OperatorEventLog";
import type { StandSimulator } from "./simulators/MockStand";
import type { UIController } from "./UIController";
import { ACCESS_ROLE } from "../auth/accessRole";
import { DASHBOARD_PROVIDER_KIND } from "../data/providers/providerReload";

interface ProviderBase {
	readonly dataSource: DashboardDataSource;
	readonly eventLog: OperatorEventReader;
	dispose(): void;
}

export type StandProvider = ProviderBase &
	(
		| {
				readonly role: typeof ACCESS_ROLE.Viewer;
				readonly kind: typeof DASHBOARD_PROVIDER_KIND.Live;
				readonly controller?: never;
				readonly simulator?: never;
		  }
		| {
				readonly role: typeof ACCESS_ROLE.Operator;
				readonly kind: typeof DASHBOARD_PROVIDER_KIND.Live;
				readonly controller: UIController;
				readonly simulator?: never;
		  }
		| {
				readonly role: typeof ACCESS_ROLE.Operator;
				readonly kind: typeof DASHBOARD_PROVIDER_KIND.Demo;
				readonly controller: UIController;
				readonly simulator: StandSimulator;
		  }
	);

/** Only operator providers construct a controller with command-writing methods. */
export function createStandProvider(
	selection: StandProviderSelection,
): StandProvider {
	const eventLog = new OperatorEventLog();
	if (selection.kind === DASHBOARD_PROVIDER_KIND.Live) {
		setGlobalTransport(createDefaultTransport());
		const dataSource = createDashboardDataSource(GDT);
		if (selection.role === ACCESS_ROLE.Viewer) {
			const communicationLog = createCommunicationLog(
				GDT,
				eventLog,
				statusSource,
			);
			return {
				role: ACCESS_ROLE.Viewer,
				kind: DASHBOARD_PROVIDER_KIND.Live,
				dataSource,
				eventLog,
				/** Releases resources owned by this object. */
				dispose: () => communicationLog.dispose(),
			};
		}
		const controller = createGdtStandController(GDT, eventLog);
		const communicationLog = createCommunicationLog(
			GDT,
			eventLog,
			statusSource,
		);
		return {
			role: ACCESS_ROLE.Operator,
			kind: DASHBOARD_PROVIDER_KIND.Live,
			dataSource,
			controller,
			eventLog,
			/** Releases resources owned by this object. */
			dispose() {
				communicationLog.dispose();
				controller.dispose();
			},
		};
	}

	setGlobalTransport(new TransportNothing());
	const demo = createDemoGdtProvider(GDT);
	const controller = createGdtStandController(
		GDT,
		eventLog,
		DASHBOARD_PROVIDER_KIND.Demo,
	);
	const simulator = new GdtDemoStand(GDT);
	return {
		role: ACCESS_ROLE.Operator,
		kind: DASHBOARD_PROVIDER_KIND.Demo,
		dataSource: demo.dataSource,
		controller,
		simulator,
		eventLog,
		/** Releases resources owned by this object. */
		dispose() {
			controller.dispose();
			simulator.dispose();
			demo.dispose();
		},
	};
}
