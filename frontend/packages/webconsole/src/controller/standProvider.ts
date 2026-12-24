import {
	GDT,
	setGlobalTransport,
	createDefaultTransport,
} from "@river-dash/global-data-source";
import { TransportNothing } from "@river-dash/global-data-source/network_stream";
import { createDemoGdtProvider } from "../data/gdt/demoGdtProvider";
import { createCommunicationLog } from "../data/status/communicationLogSource";
import type { StandProviderSelection } from "../data/providers/providerReload";
import { statusSource } from "../data/status/statusSource";
import { createGdtStandController } from "./gdtStandController";
import { GdtDemoStand } from "./simulators/GdtDemoStand";
import { OperatorEventLog } from "./OperatorEventLog";
import type { OperatorEventReader } from "../contracts/operatorEvents";
import type { DemoStandSimulator } from "./simulators/standSimulator";
import type { UIController } from "./UIController";
import {
	DASHBOARD_ORIGIN,
	DASHBOARD_PROVIDER_KIND,
	type DashboardOrigin_t,
	type DashboardProviderKind_t,
} from "../contracts/dashboardProvider";

interface ProviderBase {
	readonly origin: DashboardOrigin_t;
	readonly eventLog: OperatorEventReader;
	dispose(): void;
}

export type StandProvider = ProviderBase & {
	readonly kind: DashboardProviderKind_t;
	readonly origin: DashboardOrigin_t;
	readonly controller: UIController;
	readonly simulator?: DemoStandSimulator;
};

/** Only operator providers construct a controller with command-writing methods. */
export function createStandProvider(
	selection: StandProviderSelection,
): StandProvider {
	const eventLog = new OperatorEventLog();
	if (selection.kind === DASHBOARD_PROVIDER_KIND.Live) {
		setGlobalTransport(createDefaultTransport());
		const controller = createGdtStandController(GDT, eventLog);
		const communicationLog = createCommunicationLog(
			GDT,
			eventLog,
			statusSource,
		);
		return {
			kind: DASHBOARD_PROVIDER_KIND.Live,
			origin: DASHBOARD_ORIGIN.Live,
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
		kind: DASHBOARD_PROVIDER_KIND.Demo,
		origin: DASHBOARD_ORIGIN.Demo,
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
