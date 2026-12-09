import { GDT, setGlobalTransport, createDefaultTransport } from "@river-dash/global-data-source";
import { TransportNothing } from "@river-dash/global-data-source/network_stream";
import { createDashboardDataSource } from "../data/dashboardDataSource";
import { createDemoGdtProvider } from "../data/demoGdtProvider";
import { createCommunicationLog } from "../data/communicationLogSource";
import type { StandProviderSelection } from "../data/providerReload";
import type { DashboardDataSource } from "../data/types";
import { statusSource } from "../data/statusSource";
import { createGdtStandController } from "./gdtStandController";
import { GdtDemoStand } from "./GdtDemoStand";
import { OperatorEventLog, type OperatorEventReader } from "./OperatorEventLog";
import type { StandSimulator } from "./MockStand";
import type { UIController } from "./UIController";

interface ProviderBase {
	readonly dataSource: DashboardDataSource;
	readonly eventLog: OperatorEventReader;
	dispose(): void;
}

export type StandProvider = ProviderBase & (
	| { readonly role: "viewer"; readonly kind: "live"; readonly controller?: never; readonly simulator?: never }
	| { readonly role: "operator"; readonly kind: "live"; readonly controller: UIController; readonly simulator?: never }
	| { readonly role: "operator"; readonly kind: "demo"; readonly controller: UIController; readonly simulator: StandSimulator }
);

/** Only operator providers construct a controller with command-writing methods. */
export function createStandProvider(selection: StandProviderSelection): StandProvider {
	const eventLog = new OperatorEventLog();
	if (selection.kind === "live") {
		setGlobalTransport(createDefaultTransport());
		const dataSource = createDashboardDataSource(GDT);
		if (selection.role === "viewer") {
			const communicationLog = createCommunicationLog(GDT, eventLog, statusSource);
			return {
				role: "viewer", kind: "live", dataSource, eventLog,
				dispose: () => communicationLog.dispose(),
			};
		}
		const controller = createGdtStandController(GDT, eventLog);
		const communicationLog = createCommunicationLog(GDT, eventLog, statusSource);
		return {
			role: "operator", kind: "live", dataSource, controller, eventLog,
			dispose() {
				communicationLog.dispose();
				controller.dispose();
			},
		};
	}

	setGlobalTransport(new TransportNothing());
	const demo = createDemoGdtProvider(GDT);
	const controller = createGdtStandController(GDT, eventLog, "demo");
	const simulator = new GdtDemoStand(GDT);
	return {
		role: "operator", kind: "demo", dataSource: demo.dataSource, controller, simulator, eventLog,
		dispose() {
			controller.dispose();
			simulator.dispose();
			demo.dispose();
		},
	};
}
