import { useMemo } from "react";
import { PIDViewer, parseDiagram } from "@de-nile/pid-viewer";
import "@de-nile/pid-viewer/style.css";
import type { DashboardDataSource } from "../../data/types";
import { createDiagramDataSource } from "./diagramDataSource";
import config from "./team-diagram.json";

const diagram = parseDiagram(config);

export function DiagramPanel({ dataSource }: { dataSource?: DashboardDataSource }) {
  const source = useMemo(
    () => dataSource ? createDiagramDataSource(dataSource) : undefined,
    [dataSource],
  );
  return (
    <div style={{ width: "100%", height: "100%", minHeight: 0 }}>
      <PIDViewer diagram={diagram} presentation="symbols" dataSource={source} />
    </div>
  );
}
