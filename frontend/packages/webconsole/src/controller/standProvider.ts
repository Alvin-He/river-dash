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
import { ACCESS_ROLE } from "../auth/accessRole";
import {
	DASHBOARD_ORIGIN,
	DASHBOARD_PROVIDER_KIND,
	type DashboardOrigin_t,
} from "../contracts/dashboardProvider";

interface ProviderBase {
	readonly origin: DashboardOrigin_t;
	readonly eventLog: OperatorEventReader;
	dispose(): void;
}

export type StandProvider = ProviderBase &
	(
		| {
				readonly role: typeof ACCESS_ROLE.Viewer;
				readonly kind: typeof DASHBOARD_PROVIDER_KIND.Live;
				readonly origin: typeof DASHBOARD_ORIGIN.Live;
				readonly controller?: never;
				readonly simulator?: never;
		  }
		| {
				readonly role: typeof ACCESS_ROLE.Operator;
				readonly kind: typeof DASHBOARD_PROVIDER_KIND.Live;
				readonly origin: typeof DASHBOARD_ORIGIN.Live;
				readonly controller: UIController;
				readonly simulator?: never;
		  }
		| {
				readonly role: typeof ACCESS_ROLE.Operator;
				readonly kind: typeof DASHBOARD_PROVIDER_KIND.Demo;
				readonly origin: typeof DASHBOARD_ORIGIN.Demo;
				readonly controller: UIController;
				readonly simulator: DemoStandSimulator;
		  }
	);

/** Only operator providers construct a controller with command-writing methods. */
export function createStandProvider(
	selection: StandProviderSelection,
): StandProvider {
	const eventLog = new OperatorEventLog();
	if (selection.kind === DASHBOARD_PROVIDER_KIND.Live) {
		setGlobalTransport(createDefaultTransport());
		if (selection.role === ACCESS_ROLE.Viewer) {
			const communicationLog = createCommunicationLog(
				GDT,
				eventLog,
				statusSource,
			);
			return {
				role: ACCESS_ROLE.Viewer,
				kind: DASHBOARD_PROVIDER_KIND.Live,
				origin: DASHBOARD_ORIGIN.Live,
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
		role: ACCESS_ROLE.Operator,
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
