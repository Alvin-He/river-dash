import type { Ref } from "react";
import {
  PIDViewer,
  parseDiagram,
  type Diagram,
  type PIDViewerHandle
} from "@de-nile/pid-viewer";

import config from "./team-diagram.json";
import "@de-nile/pid-viewer/style.css";
import { diagramDataSource } from "./diagramDataSource";
import { PID_THEME, type PidTheme_t } from "./pidTheme";

// Demo bindings only. Copy config to a local JSON file and replace the bindings
// after the telemetry topic names, units and state values are agreed.
const sampleDiagram = parseDiagram(config);

export function DiagramPanel({
  ref,
  diagram = sampleDiagram,
	  theme = PID_THEME.Light,
  showControls = true
}: {
  ref?: Ref<PIDViewerHandle>;
  diagram?: Diagram;
	  theme?: PidTheme_t;
  showControls?: boolean;
}) {
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        minWidth: 0,
        minHeight: 0,
        flex: 1
      }}>
      <PIDViewer
        ref={ref}
        diagram={diagram}
        presentation="symbols"
        dataSource={diagramDataSource}
        theme={theme}
        showControls={showControls}
      />
    </div>
  );
}
