import { useRef } from "react";
import type { GlobalDataTable } from "@river-dash/global-data-source";
import type { Transport } from "@river-dash/global-data-source/network_stream";
import type { Diagram, PIDViewerHandle } from "@de-nile/pid-viewer";
import { ModuleFrame } from "../../components/ModuleFrame";
import { DiagramPanel } from "./DiagramPanel";
import { PID_THEME, type PidTheme_t } from "./pidTheme";

/** Renders the PIDModule component. */
export function PIDModule({
	title = "P&ID",
	isAffected = false,
	theme = PID_THEME.Dark,
	diagram,
	table,
}: {
	table: GlobalDataTable<Transport>;
	title?: string;
	isAffected?: boolean;
	theme?: PidTheme_t;
	diagram?: Diagram;
}) {
	const viewerRef = useRef<PIDViewerHandle>(null);
	const actions = (
		<span className="inline-flex items-center gap-[2px]" data-no-drag>
			<button
				type="button"
				className="h-[23px] min-w-[23px] rounded-[3px] border border-console-border bg-console-raised px-[6px] py-[3px] font-console text-console-control leading-none text-console-text-primary cursor-pointer hover:border-console-text-secondary hover:bg-console-panel focus-visible:outline-2 focus-visible:outline-console-accent focus-visible:outline-offset-[-2px]"
				aria-label="Zoom in P&ID"
				onClick={() => {
					void viewerRef.current?.zoomIn();
				}}
			>
				+
			</button>
			<button
				type="button"
				className="h-[23px] min-w-[23px] rounded-[3px] border border-console-border bg-console-raised px-[6px] py-[3px] font-console text-console-control leading-none text-console-text-primary cursor-pointer hover:border-console-text-secondary hover:bg-console-panel focus-visible:outline-2 focus-visible:outline-console-accent focus-visible:outline-offset-[-2px]"
				aria-label="Zoom out P&ID"
				onClick={() => {
					void viewerRef.current?.zoomOut();
				}}
			>
				-
			</button>
			<button
				type="button"
				className="h-[23px] min-w-[23px] rounded-[3px] border border-console-border bg-console-raised px-[6px] py-[3px] font-console text-console-control leading-none text-console-text-primary cursor-pointer hover:border-console-text-secondary hover:bg-console-panel focus-visible:outline-2 focus-visible:outline-console-accent focus-visible:outline-offset-[-2px]"
				aria-label="Fit P&ID to view"
				onClick={() => {
					void viewerRef.current?.fitView();
				}}
			>
				Fit
			</button>
		</span>
	);
	return (
		<ModuleFrame
			title={title}
			className={isAffected ? "affected-module" : ""}
			actions={actions}
		>
			<DiagramPanel
				table={table}
				ref={viewerRef}
				theme={theme}
				diagram={diagram}
				showControls={false}
			/>
		</ModuleFrame>
	);
}
