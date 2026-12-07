import {
  forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState,
} from "react";
import type { LayoutSnapshot } from "../../layout/layoutConfigurations";
import { layoutStorageKey, type LayoutScope } from "../../layout/layoutStorage";
import {
  DEFAULT_SURFACE, MIN_SURFACE_WIDTH, listModules, minWidthFor, minHeightFor, repeatableModuleKind,
  type ModuleKind, type ManagedModule, type RepeatableModuleKind,
} from "../../layout/dashboardLayout";
import { useDashboardLayout } from "../../layout/useDashboardLayout";
import { ModuleWindow } from "../ModuleWindow/ModuleWindow";
import { FloatingModule } from "../FloatingModule";
import type { StandProvider } from "../../controller/standProvider";
import { MockStandModule } from "../../modules/mock-stand/MockStandModule";
import { LiveStandModule } from "../../modules/mode-controls/LiveStandModule";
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
import { useDataSnapshot } from "../../data/useDataSnapshot";
import { toTelemetryReadings } from "../../modules/telemetry/toTelemetryReadings";
import { toGraphSeries } from "../../modules/time-series-graph/toGraphSeries";
import styles from "./DashboardCanvas.module.css";

export type { ManagedModule } from "../../layout/dashboardLayout";

export interface DashboardCanvasHandle {
  getLayoutSnapshot: () => LayoutSnapshot;
  applyLayoutSnapshot: (snapshot: LayoutSnapshot) => void;
  addModule: (kind: ModuleKind) => string;
  removeModule: (id: string) => void;
}

interface DashboardCanvasProps {
  isLocked: boolean;
  resetSequence: number;
  onModulesChange?: (modules: ManagedModule[]) => void;
  provider: StandProvider;
  layoutScope: LayoutScope;
  canOperateStand: boolean;
}

function settingsKey(id: string, kind: RepeatableModuleKind, scope: LayoutScope): string {
  const base = kind === "graphs" ? GRAPH_SETTINGS_KEY : TELEMETRY_SETTINGS_KEY;
  return layoutStorageKey(id === kind ? base : `${base}:${id}`, scope);
}

/** Renders the current module membership with shared data and layout state. */
export const DashboardCanvas = forwardRef<DashboardCanvasHandle, DashboardCanvasProps>(
  function DashboardCanvas({ isLocked, resetSequence, onModulesChange, provider, layoutScope, canOperateStand }, ref) {
    const snapshot = useDataSnapshot(provider.dataSource);
    const readings = useMemo(() => toTelemetryReadings(snapshot), [snapshot]);
    const series = useMemo(() => toGraphSeries(snapshot), [snapshot]);
    const canvasRef = useRef<HTMLElement>(null);
    const graphRefs = useRef(new Map<string, TimeSeriesGraphHandle>());
    const telemetryRefs = useRef(new Map<string, TelemetryModuleHandle>());
    const pendingSettings = useRef<LayoutSnapshot | null>(null);
    const [settingsApplySequence, setSettingsApplySequence] = useState(0);
    const [viewport, setViewport] = useState(DEFAULT_SURFACE);
    const [draggedChannel, setDraggedChannel] = useState<string | null>(null);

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

    function renderOperationalPanel(id: Exclude<ModuleKind, RepeatableModuleKind>) {
      const isAffected = affectedModuleIds.has(id);
      if (id === "pid") {
        return <PIDModule title="P&ID — Sample layout"
          dataSource={provider.kind === "live" ? provider.dataSource : undefined}
          isAffected={isAffected} />;
      }
      if (id === "events") {
        return <OperatorEventsModule log={provider.eventLog} kind={provider.kind} isAffected={isAffected} />;
      }
      if (provider.kind === "live") {
        switch (id) {
          case "pressure":
            return <PlaceholderModule title="Stand simulator" message="Unavailable in live sessions" isAffected={isAffected} />;
          case "controls":
            return <LiveStandModule controller={provider.controller} isAffected={isAffected} />;
        }
      }
      switch (id) {
        case "pressure":
          return !canOperateStand
            ? <PlaceholderModule title="Stand simulator" message="View-only access — simulator controls are unavailable" isAffected={isAffected} />
            : <MockStandModule controller={provider.controller} simulator={provider.simulator} isAffected={isAffected} />;
        case "controls":
          return !canOperateStand
            ? <PlaceholderModule title="Mode & Valve Control" message="View-only access — simulated stand commands are unavailable" isAffected={isAffected} />
            : <ModeControlsModule controller={provider.controller} isAffected={isAffected} />;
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
                source={provider.kind}
                canPopOut={true}
                showRemove={true}
                onRemove={!isLocked ? () => removeInstance(id) : undefined}
              >
                {kind === "graphs" ? (
                  <TimeSeriesGraphModule
                    series={series}
                    origin={snapshot.origin}
                    ref={handle => {
                      if (handle) graphRefs.current.set(id, handle);
                      else graphRefs.current.delete(id);
                    }}
                    storageKey={settingsKey(id, kind, layoutScope)}
                    title={label}
                    isAffected={affectedModuleIds.has(id)}
                    draggedChannel={draggedChannel}
                    onChannelDragEnd={() => setDraggedChannel(null)}
                  />
                ) : kind === "telemetry" ? (
                  <TelemetryModule
                    ref={handle => {
                      if (handle) telemetryRefs.current.set(id, handle);
                      else telemetryRefs.current.delete(id);
                    }}
                    readings={readings}
                    origin={snapshot.origin}
                    storageKey={settingsKey(id, kind, layoutScope)}
                    title={label}
                    isAffected={affectedModuleIds.has(id)}
                    onChannelDragStart={setDraggedChannel}
                    onChannelDragEnd={() => setDraggedChannel(null)}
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
