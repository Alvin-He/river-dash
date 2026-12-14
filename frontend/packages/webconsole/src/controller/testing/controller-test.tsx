/** Deterministic, development-only GDT Demo fixture for real browser UI tests. */
import { createRoot } from "react-dom/client";
import { GlobalDataTable } from "@river-dash/global-data-source";
import {
	NetworkTopicStream,
	TransportNothing,
} from "@river-dash/global-data-source/network_stream";
import { createDemoGdtProvider } from "../../data/gdt/demoGdtProvider";
import { createGdtStandController } from "../gdtStandController";
import { GdtDemoStand } from "../simulators/GdtDemoStand";
import { OperatorEventLog } from "../OperatorEventLog";
import { ModeControlsModule } from "../../modules/mode-controls/ModeControlsModule";
import { DemoStandModule } from "../../modules/demo-stand/DemoStandModule";
import "../../styles/consoleBase.css";

const table = new GlobalDataTable(
	new NetworkTopicStream(new TransportNothing()),
);
createDemoGdtProvider(table);
const controller = createGdtStandController(
	table,
	new OperatorEventLog(),
	"demo",
);
const stand = new GdtDemoStand(table, false);
stand.reportMode("CHECKOUT");
stand.reportValve("OF", "CLOSED");

createRoot(document.getElementById("root")!).render(
	<main
		style={{
			display: "grid",
			gap: 24,
			padding: 24,
			gridTemplateColumns: "repeat(auto-fit, minmax(350px, 1fr))",
		}}
	>
		<section aria-label="Operator controls">
			<ModeControlsModule controller={controller} />
		</section>
		<section aria-label="Simulated stand controls">
			<DemoStandModule controller={controller} simulator={stand} />
		</section>
	</main>,
);
