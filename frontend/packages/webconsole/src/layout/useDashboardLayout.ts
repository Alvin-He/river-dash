import { useRef, useState } from "react";
import { layoutStorageKey, type LayoutScope_t } from "./layoutStorage";
import { parseLayoutSnapshot, type LayoutSnapshot } from "./layoutConfigurations";
import { ACTIVE_LAYOUT_STORAGE_KEY, MAX_LAYOUT_REFERENCE_WIDTH } from "./layoutConstants";
import {
  addDashboardModule, removeDashboardModule, type ModuleKind_t,
  createInitialLayout, DEFAULT_SURFACE, findChangedNeighborIds, findMoveAffectedModules,
  fitLayoutToWidth, MIN_SURFACE_WIDTH, parseSavedLayout, resizeWithNeighbors,
  resolveModulePosition, requiredSurfaceHeight,
  type DashboardLayout, type ModulePosition, type SurfaceBounds,
} from "./dashboardLayout";

type ResizeStart = { moduleId: string; layout: DashboardLayout };
type DragPreview = { moduleId: string; position: ModulePosition };

function persistLayout(storageKey: string, layout: DashboardLayout, referenceWidth: number) {
  try { localStorage.setItem(storageKey, JSON.stringify({ version: 1, layout, referenceWidth })); }
  catch { /* storage may be unavailable */ }
}

function loadLayout(storageKey: string): { layout: DashboardLayout; referenceWidth: number } {
  try {
    const raw = JSON.parse(localStorage.getItem(storageKey) ?? "null");
    const restored = parseSavedLayout(raw);
    const width = raw?.referenceWidth;
    return {
      layout: restored ?? createInitialLayout(),
      referenceWidth: restored && typeof width === "number" && Number.isFinite(width) &&
        width >= MIN_SURFACE_WIDTH && width <= MAX_LAYOUT_REFERENCE_WIDTH ? width : DEFAULT_SURFACE.width,
    };
  } catch { return { layout: createInitialLayout(), referenceWidth: DEFAULT_SURFACE.width }; }
}

/**
 * Committed geometry is independent of viewport-derived packing, so temporarily
 * narrowing a browser doesn't overwrite the user's larger-screen arrangement.
 * Drag/resize commits and explicit layout resets update local storage.
 */
export function useDashboardLayout(viewport: SurfaceBounds, scope: LayoutScope_t) {
  const storageKey = layoutStorageKey(ACTIVE_LAYOUT_STORAGE_KEY, scope);
  const [saved, setSaved] = useState(() => loadLayout(storageKey));
  const committed = saved.layout;
  const [liveResize, setLiveResize] = useState<DashboardLayout | null>(null);
  const liveResizeRef = useRef<DashboardLayout | null>(null);
  const [dragPreview, setDragPreview] = useState<DragPreview | null>(null);
  const [resizeStart, setResizeStart] = useState<ResizeStart | null>(null);
  const resizeStartRef = useRef<ResizeStart | null>(null);

  // Derive narrow-window layout during render: no viewport-triggered state effect.
  const positions = liveResize ?? fitLayoutToWidth(committed, viewport.width, saved.referenceWidth);
  const bounds = {
    width: Math.max(MIN_SURFACE_WIDTH, viewport.width),
    height: requiredSurfaceHeight(positions, viewport.height),
  };
  const affectedModuleIds = new Set(
    dragPreview
      ? findMoveAffectedModules(dragPreview.moduleId, dragPreview.position, positions, bounds)
      : resizeStart
        ? findChangedNeighborIds(resizeStart.moduleId, resizeStart.layout, positions)
        : [],
  );

  function clearInteraction() {
    setDragPreview(null);
    setLiveResize(null);
    liveResizeRef.current = null;
    resizeStartRef.current = null;
    setResizeStart(null);
  }

  function commitLayout(layout: DashboardLayout, referenceWidth: number) {
    clearInteraction();
    setSaved({ layout, referenceWidth });
    persistLayout(storageKey, layout, referenceWidth);
  }

  const updatePosition = (moduleId: string) => (requested: ModulePosition) => {
    const next = resolveModulePosition(moduleId, requested, positions, bounds);
    commitLayout(next, viewport.width);
  };
  const updateResize = (moduleId: string) => (requested: ModulePosition, direction: string) => {
    const baseline = resizeStartRef.current?.moduleId === moduleId
      ? resizeStartRef.current.layout : positions;
    const next = resizeWithNeighbors(moduleId, requested, direction, baseline, bounds);
    liveResizeRef.current = next;
    setLiveResize(next);
  };
  const previewMove = (moduleId: string) => (position: ModulePosition) =>
    setDragPreview({ moduleId, position });
  const clearDragPreview = () => setDragPreview(null);
  const beginResize = (moduleId: string) => () => {
    setDragPreview(null);
    const snapshot = { moduleId, layout: positions };
    resizeStartRef.current = snapshot;
    setResizeStart(snapshot);
    liveResizeRef.current = null;
    setLiveResize(null);
  };
  const endResize = () => {
    commitLayout(liveResizeRef.current ?? positions, viewport.width);
  };
  /** Capture the committed (potentially wider) arrangement, not responsive packing. */
  const getLayoutSnapshot = (): LayoutSnapshot => ({
    version: 1,
    referenceWidth: saved.referenceWidth,
    layout: Object.fromEntries(Object.entries(committed).map(([id, p]) => [id, { ...p }])),
  });
  const applyLayoutSnapshot = (input: LayoutSnapshot): LayoutSnapshot => {
    const snapshot = parseLayoutSnapshot(input);
    if (!snapshot) throw new Error("Cannot load an invalid layout configuration.");
    commitLayout(snapshot.layout, snapshot.referenceWidth);
    return snapshot;
  };
  const addModule = (kind: ModuleKind_t): string => {
    // Place additions in the current viewport, including narrow layouts.
    const result = addDashboardModule(positions, kind, viewport.width);
    commitLayout(result.layout, viewport.width);
    return result.id;
  };
  const removeModule = (id: string) => {
    commitLayout(removeDashboardModule(committed, id), saved.referenceWidth);
  };
  const resetLayout = () => {
    commitLayout(createInitialLayout(), DEFAULT_SURFACE.width);
  };

  return {
    positions, bounds, affectedModuleIds, updatePosition, updateResize,
    previewMove, clearDragPreview, beginResize, endResize, resetLayout,
    getLayoutSnapshot, applyLayoutSnapshot, addModule, removeModule,
  };
}
