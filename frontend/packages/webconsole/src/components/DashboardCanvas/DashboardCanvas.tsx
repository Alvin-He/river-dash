import {
  forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState,
} from "react";
import type { LayoutSnapshot } from "../../layout/layoutConfigurations";
import { layoutStorageKey, type LayoutScope_t } from "../../layout/layoutStorage";
import {
  DEFAULT_SURFACE, MIN_SURFACE_WIDTH, listModules, minWidthFor, minHeightFor, repeatableModuleKind,
  type ModuleKind_t, type ManagedModule, type RepeatableModuleKind_t,
} from "../../layout/dashboardLayout";
import { useDashboardLayout } from "../../layout/useDashboardLayout";
import { ModuleWindow } from "../ModuleWindow/ModuleWindow";
import { MODULE_WINDOW_SOURCE } from "../ModuleWindow/moduleWindowSource";
import { FloatingModule } from "../FloatingModule";
import type { UIController } from "../../controller/UIController";
import type { StandSimulator } from "../../controller/MockStand";
import type { OperatorEventReader } from "../../controller/OperatorEventLog";
import { MockStandModule } from "../../modules/mock-stand/MockStandModule";
import { ModeControlsModule } from "../../modules/mode-controls/ModeControlsModule";
import { OperatorEventsModule } from "../../modules/operator-events/OperatorEventsModule";
import { PlaceholderModule } from "../../modules/placeholder";
import { PIDModule } from "../../modules/pid/PIDModule";
import {
  TelemetryModule, type TelemetryModuleHandle,
} from "../../modules/telemetry";
import { TELEMETRY_SETTINGS_KEY } from "../../modules/telemetry/telemetrySettings";
import {
  TimeSeriesGraphModule, type TimeSeriesGraphHandle,
} from "../../modules/time-series-graph";
import { GRAPH_SETTINGS_KEY, type GraphSettings } from "../../modules/time-series-graph/graphSettings";
import type { TelemetrySettings } from "../../modules/telemetry/telemetrySettings";
import type { GdtTopicBinding as GdtTopicBindingConfig } from "../../data/gdtBinding";
import { DATA_ORIGIN, type DashboardDataSource } from "../../data/types";
import { DASHBOARD_PROVIDER_KIND, type DashboardProviderKind_t } from "../../data/providerReload";
import { useDataSnapshot } from "../../data/useDataSnapshot";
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
	simulator?: StandSimulator;
  eventLog: OperatorEventReader;
  dataSource: DashboardDataSource;
  layoutScope: LayoutScope_t;
  readOnly?: boolean;
  provider?: DashboardProviderKind_t;
}

function settingsKey(id: string, kind: RepeatableModuleKind_t, scope: LayoutScope_t): string {
  const base = kind === "graphs" ? GRAPH_SETTINGS_KEY : TELEMETRY_SETTINGS_KEY;
  return layoutStorageKey(id === kind ? base : `${base}:${id}`, scope);
}

/** Renders the current module membership with shared data and layout state. */
export const DashboardCanvas = forwardRef<DashboardCanvasHandle, DashboardCanvasProps>(
  function DashboardCanvas({ isLocked, resetSequence, onModulesChange, controller, simulator, eventLog, dataSource, layoutScope, readOnly = false, provider = DASHBOARD_PROVIDER_KIND.Demo }, ref) {
    const snapshot = useDataSnapshot(dataSource);
    const canvasRef = useRef<HTMLElement>(null);
    const graphRefs = useRef(new Map<string, TimeSeriesGraphHandle>());
    const telemetryRefs = useRef(new Map<string, TelemetryModuleHandle>());
    const pendingSettings = useRef<LayoutSnapshot | null>(null);
    const [settingsApplySequence, setSettingsApplySequence] = useState(0);
    const [viewport, setViewport] = useState(DEFAULT_SURFACE);
    const [draggedBinding, setDraggedBinding] = useState<GdtTopicBindingConfig | null>(null);

    useEffect(() => {
      const element = canvasRef.current;
      if (!element) return;
      const measure = () => {
        const style = getComputedStyle(element);
        const horizontalPadding = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
        const verticalPadding = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
        setViewport({
          width: Math.max(MIN_SURFACE_WIDTH, Math.floor(element.clientWidth - horizontalPadding)),
          height: Math.max(280, Math.floor(element.clientHeight - verticalPadding)),
        });
      };
      const observer = new ResizeObserver(measure);
      observer.observe(element);
      measure();
      return () => observer.disconnect();
    }, []);

    const {
      positions, bounds, resetLayout, affectedModuleIds,
      updatePosition, updateResize, previewMove, clearDragPreview,
      beginResize, endResize, getLayoutSnapshot, applyLayoutSnapshot,
      addModule, removeModule,
    } = useDashboardLayout(viewport, layoutScope);
    const instances = listModules(positions);
    const instanceIds = instances.map(item => item.id).join("|");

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
        const settings = perModule[id] ?? (id === "graphs" ? snapshot.graphSettings : undefined);
        if (settings) handle.applySettings(settings as GraphSettings);
      }
      for (const [id, handle] of telemetryRefs.current) {
        const settings = perModule[id] ?? (id === "telemetry" ? snapshot.telemetrySettings : undefined);
        if (settings) handle.applySettings(settings as TelemetrySettings);
      }
    }, [settingsApplySequence]);

    const removeInstance = useCallback((id: string) => {
      removeModule(id);
      const kind = repeatableModuleKind(id);
      if (!kind) return;
      try { localStorage.removeItem(settingsKey(id, kind, layoutScope)); }
      catch { /* Storage can be unavailable; removal still succeeds. */ }
    }, [removeModule, layoutScope]);

    useImperativeHandle(ref, () => ({
      getLayoutSnapshot: () => {
        const snapshot = getLayoutSnapshot();
        const moduleSettings: NonNullable<LayoutSnapshot["moduleSettings"]> = {};
        for (const [id, handle] of graphRefs.current) moduleSettings[id] = handle.getSettings();
        for (const [id, handle] of telemetryRefs.current) moduleSettings[id] = handle.getSettings();
        return { ...snapshot, moduleSettings };
      },
      applyLayoutSnapshot: (snapshot) => {
        if (isLocked) throw new Error("Unlock layout editing before loading a configuration.");
        pendingSettings.current = applyLayoutSnapshot(snapshot);
        setSettingsApplySequence(sequence => sequence + 1);
      },
      addModule: (kind) => {
        if (isLocked) throw new Error("Unlock layout editing before adding modules.");
        return addModule(kind);
      },
      removeModule: (id) => {
        if (isLocked) throw new Error("Unlock layout editing before removing modules.");
        removeInstance(id);
      },
    }), [getLayoutSnapshot, applyLayoutSnapshot, addModule, removeInstance, isLocked]);

    const previousReset = useRef(resetSequence);
    useEffect(() => {
      if (previousReset.current === resetSequence) return;
      previousReset.current = resetSequence;
      resetLayout();
    }, [resetSequence, resetLayout]);

    function renderOperationalPanel(kind: ModuleKind_t) {
      const isAffected = affectedModuleIds.has(kind);
      switch (kind) {
        case "pressure":
          return readOnly || provider === DASHBOARD_PROVIDER_KIND.Live
            ? <PlaceholderModule title="Stand simulator" message={provider === DASHBOARD_PROVIDER_KIND.Live ? "The stand simulator is only available in Demo mode." : "View-only access — simulator controls are unavailable"} isAffected={isAffected} />
            : simulator && controller
              ? <MockStandModule controller={controller} simulator={simulator} isAffected={isAffected} />
              : <PlaceholderModule title="Stand simulator" message="The demo simulator is unavailable." isAffected={isAffected} />;
        case "controls":
          return readOnly || !controller
            ? <PlaceholderModule title="Mode & Valve Control" message="View-only access — operator commands are unavailable" isAffected={isAffected} />
            : <ModeControlsModule controller={controller} isAffected={isAffected} />;
        case "events":
          return <OperatorEventsModule log={eventLog} isAffected={isAffected} />;
        case "pid":
          return <PIDModule title="P&ID" isAffected={isAffected} />;
        default:
          return <PlaceholderModule title={kind} message="This module is unavailable." isAffected={isAffected} />;
      }
    }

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
      <section ref={canvasRef} className={styles.canvas} aria-label="Movable dashboard modules">
        <div className={styles.surface} style={{ height: bounds.height }}>
          {instances.map(({ id, kind, label }) => (
            <FloatingModule key={id} {...panelEvents(id)} minHeight={minHeightFor(id)}>
              <ModuleWindow
                label={label}
                source={snapshot.origin === DATA_ORIGIN.Live ? MODULE_WINDOW_SOURCE.Live : MODULE_WINDOW_SOURCE.Simulation}
                canPopOut={true}
                showRemove={true}
                onRemove={!isLocked ? () => removeInstance(id) : undefined}
              >
                {kind === "graphs" ? (
                  <TimeSeriesGraphModule
                    origin={snapshot.origin}
                    ref={handle => {
                      if (handle) graphRefs.current.set(id, handle);
                      else graphRefs.current.delete(id);
                    }}
                    storageKey={settingsKey(id, kind, layoutScope)}
                    title={label}
                    isAffected={affectedModuleIds.has(id)}
                    draggedGdtBinding={draggedBinding}
                    onGdtBindingDragEnd={() => setDraggedBinding(null)}
                  />
                ) : kind === "telemetry" ? (
                  <TelemetryModule
                    ref={handle => {
                      if (handle) telemetryRefs.current.set(id, handle);
                      else telemetryRefs.current.delete(id);
                    }}
                    origin={snapshot.origin}
                    storageKey={settingsKey(id, kind, layoutScope)}
                    title={label}
                    isAffected={affectedModuleIds.has(id)}
                    onBindingDragStart={setDraggedBinding}
                    onBindingDragEnd={() => setDraggedBinding(null)}
                  />
                ) : renderOperationalPanel(kind)}
              </ModuleWindow>
            </FloatingModule>
          ))}
          {instances.length === 0 && <p className={styles.empty}>No modules. Open the console menu to add modules or restore a layout.</p>}
        </div>
      </section>
    );
  },
);
