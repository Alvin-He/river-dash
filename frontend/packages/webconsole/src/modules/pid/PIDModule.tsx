import { useRef } from "react";
import type { Diagram, PIDViewerHandle } from "@de-nile/pid-viewer";
import { ModuleFrame } from "../../components/ModuleFrame";
import { DiagramPanel } from "./DiagramPanel";
import styles from "./PIDModule.module.css";
import { PID_THEME, type PidTheme_t } from "./pidTheme";

/** Renders the PIDModule component. */
export function PIDModule({
	title = "P&ID",
	isAffected = false,
	theme = PID_THEME.Dark,
	diagram,
}: {
	title?: string;
	isAffected?: boolean;
	theme?: PidTheme_t;
	diagram?: Diagram;
}) {
	const viewerRef = useRef<PIDViewerHandle>(null);
	const actions = (
		<span className={styles.pidActions} data-no-drag>
			<button
				type="button"
				aria-label="Zoom in P&ID"
				onClick={() => {
					void viewerRef.current?.zoomIn();
				}}
			>
				+
			</button>
			<button
				type="button"
				aria-label="Zoom out P&ID"
				onClick={() => {
					void viewerRef.current?.zoomOut();
				}}
			>
				-
			</button>
			<button
				type="button"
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
				ref={viewerRef}
				theme={theme}
				diagram={diagram}
				showControls={false}
			/>
		</ModuleFrame>
	);
}
