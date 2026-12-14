import { createRoot } from "react-dom/client";
import { GDT } from "@river-dash/global-data-source";
import { ACCESS_ROLE } from "../../../src/auth/accessRole";
import { DASHBOARD_ORIGIN } from "../../../src/contracts/dashboardProvider";
import { getGdtBindingHub } from "../../../src/data/gdt/gdtBindingHub";
import { createDemoGdtProvider } from "../../../src/data/gdt/demoGdtProvider";
import { DashboardCanvas } from "../../../src/components/DashboardCanvas/DashboardCanvas";
import type { OperatorEventReader } from "../../../src/contracts/operatorEvents";

declare global {
	interface Window {
		__dashboardCanvasProbe: {
			canvasRenders: number;
			telemetryUpdates: number;
		};
	}
}

const emptyEventLog: OperatorEventReader = {
	snapshot: () => [],
	subscribe: () => () => {},
};

localStorage.setItem(
	"river-dash-layout-v1",
	JSON.stringify({ version: 1, layout: {}, referenceWidth: 1888 }),
);

const probe = { canvasRenders: 0, telemetryUpdates: 0 };
window.__dashboardCanvasProbe = probe;
const demo = createDemoGdtProvider(GDT);
const unsubscribe = getGdtBindingHub(GDT).subscribeTopic(
	"Demo/ChamberPressure",
	(state) => {
		if (state.status === "ready") probe.telemetryUpdates += 1;
	},
);
const root = createRoot(document.getElementById("root")!);

root.render(
	<DashboardCanvas
		isLocked={false}
		resetSequence={0}
		eventLog={emptyEventLog}
		origin={DASHBOARD_ORIGIN.Demo}
		layoutScope={ACCESS_ROLE.Operator}
		onRenderObserver={() => {
			probe.canvasRenders += 1;
		}}
	/>,
);

window.addEventListener("pagehide", () => {
	unsubscribe();
	demo.dispose();
	root.unmount();
});
