import {
	forwardRef,
	useCallback,
	useEffect,
	useImperativeHandle,
	useRef,
	useState,
} from "react";
import type { LayoutSnapshot } from "../../layout/layoutConfigurations";
import {
	layoutStorageKey,
	type LayoutScope_t,
} from "../../layout/layoutStorage";
import {
	DEFAULT_SURFACE,
	MODULE_KIND,
	MIN_SURFACE_WIDTH,
	listModules,
	minWidthFor,
	minHeightFor,
	repeatableModuleKind,
	type ModuleKind_t,
	type ManagedModule,
	type RepeatableModuleKind_t,
} from "../../layout/dashboardLayout";
import { useDashboardLayout } from "../../layout/useDashboardLayout";
import { ModuleWindow } from "../ModuleWindow/ModuleWindow";
import { MODULE_WINDOW_SOURCE } from "../ModuleWindow/moduleWindowSource";
import { FloatingModule } from "../FloatingModule";
import type { UIController } from "../../controller/UIController";
import type { DemoStandSimulator } from "../../controller/simulators/standSimulator";
import type { OperatorEventReader } from "../../contracts/operatorEvents";
import { type TelemetryModuleHandle } from "../../modules/telemetry";
import { TELEMETRY_SETTINGS_KEY } from "../../modules/telemetry/telemetrySettings";
import { type TimeSeriesGraphHandle } from "../../modules/time-series-graph";
import {
	GRAPH_SETTINGS_KEY,
	type GraphSettings,
} from "../../modules/time-series-graph/graphSettings";
import type { TelemetrySettings } from "../../modules/telemetry/telemetrySettings";
import type { GdtTopicBinding as GdtTopicBindingConfig } from "../../data/gdt/gdtBinding";
import {
	DASHBOARD_ORIGIN,
	DASHBOARD_PROVIDER_KIND,
	type DashboardOrigin_t,
	type DashboardProviderKind_t,
} from "../../contracts/dashboardProvider";
import { ModuleContent } from "./ModuleContent";
import styles from "./DashboardCanvas.module.css";

export type { ManagedModule } from "../../layout/dashboardLayout";

export interface DashboardCanvasHandle {
	getLayoutSnapshot: () => LayoutSnapshot;
	applyLayoutSnapshot: (snapshot: LayoutSnapshot) => void;
	addModule: (kind: ModuleKind_t) => string;
	removeModule: (id: string) => void;
}

interface DashboardCanvasProps {
	isLocked: boolean;
	resetSequence: number;
	onModulesChange?: (modules: ManagedModule[]) => void;
	controller?: UIController;
	simulator?: DemoStandSimulator;
	eventLog: OperatorEventReader;
	origin: DashboardOrigin_t;
	layoutScope: LayoutScope_t;
	/** Optional observer used by the canvas isolation browser regression. */
	onRenderObserver?: () => void;
	readOnly?: boolean;
	provider?: DashboardProviderKind_t;
}

/** Resolves the settings storage key for one repeatable module instance. */
function settingsKey(
	id: string,
	kind: RepeatableModuleKind_t,
	scope: LayoutScope_t,
): string {
	const base =
		kind === MODULE_KIND.Graphs ? GRAPH_SETTINGS_KEY : TELEMETRY_SETTINGS_KEY;
	return layoutStorageKey(id === kind ? base : `${base}:${id}`, scope);
}

/** Renders the current module membership with shared data and layout state. */
export const DashboardCanvas = forwardRef<
	DashboardCanvasHandle,
	DashboardCanvasProps
>(function DashboardCanvas(
	{
		isLocked,
		resetSequence,
		onModulesChange,
		controller,
		simulator,
		eventLog,
		origin,
		layoutScope,
		onRenderObserver,
		readOnly = false,
		provider = DASHBOARD_PROVIDER_KIND.Demo,
	},
	ref,
) {
	useEffect(() => {
		onRenderObserver?.();
	});
	const canvasRef = useRef<HTMLElement>(null);
	const graphRefs = useRef(new Map<string, TimeSeriesGraphHandle>());
	const telemetryRefs = useRef(new Map<string, TelemetryModuleHandle>());
	const pendingSettings = useRef<LayoutSnapshot | null>(null);
	const [settingsApplySequence, setSettingsApplySequence] = useState(0);
	const [viewport, setViewport] = useState(DEFAULT_SURFACE);
	const [draggedBinding, setDraggedBinding] =
		useState<GdtTopicBindingConfig | null>(null);

	/** Adds or removes a graph's imperative settings handle from the registry. */
	function updateGraphRef(id: string, handle: TimeSeriesGraphHandle | null) {
		if (handle) graphRefs.current.set(id, handle);
		else graphRefs.current.delete(id);
	}

	/** Adds or removes a telemetry panel's imperative settings handle. */
	function updateTelemetryRef(
		id: string,
		handle: TelemetryModuleHandle | null,
	) {
		if (handle) telemetryRefs.current.set(id, handle);
		else telemetryRefs.current.delete(id);
	}

	/** Clears the active graph drag binding after the drag ends. */
	function clearDraggedBinding() {
		setDraggedBinding(null);
	}

	useEffect(() => {
		const element = canvasRef.current;
		if (!element) return;
		/** Measures the padded canvas area used for dashboard layout bounds. */
		const measure = () => {
			const style = getComputedStyle(element);
			const horizontalPadding =
				parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
			const verticalPadding =
				parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
			const measuredViewport = {
				width: Math.max(
					MIN_SURFACE_WIDTH,
					Math.floor(element.clientWidth - horizontalPadding),
				),
				height: Math.max(
					280,
					Math.floor(element.clientHeight - verticalPadding),
				),
			};
			setViewport((current) =>
				current.width === measuredViewport.width &&
				current.height === measuredViewport.height
					? current
					: measuredViewport,
			);
		};
		const observer = new ResizeObserver(measure);
		observer.observe(element);
		measure();
		return () => observer.disconnect();
	}, []);

	const {
		positions,
		bounds,
		resetLayout,
		affectedModuleIds,
		updatePosition,
		updateResize,
		previewMove,
		clearDragPreview,
		beginResize,
		endResize,
		getLayoutSnapshot,
		applyLayoutSnapshot,
		addModule,
		removeModule,
	} = useDashboardLayout(viewport, layoutScope);
	const instances = listModules(positions);
	const instanceIds = instances.map((item) => item.id).join("|");

	useEffect(() => {
		onModulesChange?.(listModules(positions));
		// Layout geometry changes do not change the list of modules.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [instanceIds, onModulesChange]);

	// Apply settings after React attaches refs for newly created panels.
	useEffect(() => {
		const snapshot = pendingSettings.current;
		if (!snapshot) return;
		pendingSettings.current = null;
		const perModule = snapshot.moduleSettings ?? {};
		for (const [id, handle] of graphRefs.current) {
			const settings =
				perModule[id] ??
				(id === MODULE_KIND.Graphs ? snapshot.graphSettings : undefined);
			if (settings) handle.applySettings(settings as GraphSettings);
		}
		for (const [id, handle] of telemetryRefs.current) {
			const settings =
				perModule[id] ??
				(id === MODULE_KIND.Telemetry ? snapshot.telemetrySettings : undefined);
			if (settings) handle.applySettings(settings as TelemetrySettings);
		}
	}, [settingsApplySequence]);

	const removeInstance = useCallback(
		(id: string) => {
			removeModule(id);
			const kind = repeatableModuleKind(id);
			if (!kind) return;
			try {
				localStorage.removeItem(settingsKey(id, kind, layoutScope));
			} catch {
				/* Storage can be unavailable; removal still succeeds. */
			}
		},
		[removeModule, layoutScope],
	);

	useImperativeHandle(
		ref,
		() => ({
			/** Returns layout snapshot. */
			getLayoutSnapshot: () => {
				const snapshot = getLayoutSnapshot();
				const moduleSettings: NonNullable<LayoutSnapshot["moduleSettings"]> =
					{};
				for (const [id, handle] of graphRefs.current)
					moduleSettings[id] = handle.getSettings();
				for (const [id, handle] of telemetryRefs.current)
					moduleSettings[id] = handle.getSettings();
				return { ...snapshot, moduleSettings };
			},
			/** Applies layout geometry and defers saved settings until refs mount. */
			applyLayoutSnapshot: (snapshot) => {
				if (isLocked)
					throw new Error(
						"Unlock layout editing before loading a configuration.",
					);
				pendingSettings.current = applyLayoutSnapshot(snapshot);
				setSettingsApplySequence((sequence) => sequence + 1);
			},
			/** Adds a module unless dashboard editing is locked. */
			addModule: (kind) => {
				if (isLocked)
					throw new Error("Unlock layout editing before adding modules.");
				return addModule(kind);
			},
			/** Removes a module and its saved instance settings unless locked. */
			removeModule: (id) => {
				if (isLocked)
					throw new Error("Unlock layout editing before removing modules.");
				removeInstance(id);
			},
		}),
		[
			getLayoutSnapshot,
			applyLayoutSnapshot,
			addModule,
			removeInstance,
			isLocked,
		],
	);

	const previousReset = useRef(resetSequence);
	useEffect(() => {
		if (previousReset.current === resetSequence) return;
		previousReset.current = resetSequence;
		resetLayout();
	}, [resetSequence, resetLayout]);

	/** Binds layout geometry and drag/resize handlers to one module instance. */
	function panelEvents(id: string) {
		return {
			position: positions[id],
			minWidth: minWidthFor(id),
			isLocked,
			onPositionChange: updatePosition(id),
			onResize: updateResize(id),
			onDragPreview: previewMove(id),
			onDragEnd: clearDragPreview,
			onResizeStart: beginResize(id),
			onResizeEnd: endResize,
		};
	}

	return (
		<section
			ref={canvasRef}
			className={styles.canvas}
			aria-label="Movable dashboard modules"
		>
			<div className={styles.surface} style={{ height: bounds.height }}>
				{instances.map(({ id, kind, label }) => (
					<FloatingModule
						key={id}
						{...panelEvents(id)}
						minHeight={minHeightFor(id)}
					>
						<ModuleWindow
							label={label}
							source={
								origin === DASHBOARD_ORIGIN.Live
									? MODULE_WINDOW_SOURCE.Live
									: MODULE_WINDOW_SOURCE.Simulation
							}
							canPopOut={true}
							showRemove={true}
							onRemove={!isLocked ? () => removeInstance(id) : undefined}
						>
							<ModuleContent
								id={id}
								kind={kind}
								label={label}
								settingsStorageKey={
									kind === MODULE_KIND.Graphs || kind === MODULE_KIND.Telemetry
										? settingsKey(id, kind, layoutScope)
										: undefined
								}
								origin={origin}
								provider={provider}
								readOnly={readOnly}
								controller={controller}
								simulator={simulator}
								eventLog={eventLog}
								isAffected={affectedModuleIds.has(id)}
								draggedBinding={draggedBinding}
								onBindingDragStart={setDraggedBinding}
								onBindingDragEnd={clearDraggedBinding}
								onGraphRef={updateGraphRef}
								onTelemetryRef={updateTelemetryRef}
							/>
						</ModuleWindow>
					</FloatingModule>
				))}
				{instances.length === 0 && (
					<p className={styles.empty}>
						No modules. Open the console menu to add modules or restore a
						layout.
					</p>
				)}
			</div>
		</section>
	);
});
