import { useRef, useState } from "react";
import { layoutStorageKey, type LayoutScope_t } from "./layoutStorage";
import {
	parseLayoutSnapshot,
	type LayoutSnapshot,
} from "./layoutConfigurations";
import {
	ACTIVE_LAYOUT_STORAGE_KEY,
	MAX_LAYOUT_REFERENCE_WIDTH,
} from "./layoutConstants";
import {
	addDashboardModule,
	removeDashboardModule,
	type ModuleKind_t,
	createInitialLayout,
	DEFAULT_SURFACE,
	findChangedNeighborIds,
	findMoveAffectedModules,
	fitLayoutToWidth,
	MIN_SURFACE_WIDTH,
	parseSavedLayout,
	resizeWithNeighbors,
	resolveModulePosition,
	requiredSurfaceHeight,
	type DashboardLayout,
	type ModulePosition,
	type SurfaceBounds,
} from "./dashboardLayout";

type ResizeStart = { moduleId: string; layout: DashboardLayout };
type DragPreview = { moduleId: string; position: ModulePosition };

/** Saves committed layout geometry and its reference width to browser storage. */
function persistLayout(
	storageKey: string,
	layout: DashboardLayout,
	referenceWidth: number,
) {
	try {
		localStorage.setItem(
			storageKey,
			JSON.stringify({ version: 1, layout, referenceWidth }),
		);
	} catch {
		/* storage may be unavailable */
	}
}

/** Restores saved geometry and falls back to the default layout when invalid. */
function loadLayout(storageKey: string): {
	layout: DashboardLayout;
	referenceWidth: number;
} {
	try {
		const raw = JSON.parse(localStorage.getItem(storageKey) ?? "null");
		const restored = parseSavedLayout(raw);
		const width = raw?.referenceWidth;
		return {
			layout: restored ?? createInitialLayout(),
			referenceWidth:
				restored &&
				typeof width === "number" &&
				Number.isFinite(width) &&
				width >= MIN_SURFACE_WIDTH &&
				width <= MAX_LAYOUT_REFERENCE_WIDTH
					? width
					: DEFAULT_SURFACE.width,
		};
	} catch {
		return {
			layout: createInitialLayout(),
			referenceWidth: DEFAULT_SURFACE.width,
		};
	}
}

/**
 * Committed geometry is independent of viewport-derived packing, so temporarily
 * narrowing a browser doesn't overwrite the user's larger-screen arrangement.
 * Drag/resize commits and explicit layout resets update local storage.
 */
export function useDashboardLayout(
	viewport: SurfaceBounds,
	scope: LayoutScope_t,
) {
	const storageKey = layoutStorageKey(ACTIVE_LAYOUT_STORAGE_KEY, scope);
	const [saved, setSaved] = useState(() => loadLayout(storageKey));
	const committed = saved.layout;
	const [liveResize, setLiveResize] = useState<DashboardLayout | null>(null);
	const liveResizeRef = useRef<DashboardLayout | null>(null);
	const [dragPreview, setDragPreview] = useState<DragPreview | null>(null);
	const [resizeStart, setResizeStart] = useState<ResizeStart | null>(null);
	const resizeStartRef = useRef<ResizeStart | null>(null);

	// Derive narrow-window layout during render: no viewport-triggered state effect.
	const positions =
		liveResize ??
		fitLayoutToWidth(committed, viewport.width, saved.referenceWidth);
	const bounds = {
		width: Math.max(MIN_SURFACE_WIDTH, viewport.width),
		height: requiredSurfaceHeight(positions, viewport.height),
	};
	const affectedModuleIds = new Set(
		dragPreview
			? findMoveAffectedModules(
					dragPreview.moduleId,
					dragPreview.position,
					positions,
					bounds,
				)
			: resizeStart
				? findChangedNeighborIds(
						resizeStart.moduleId,
						resizeStart.layout,
						positions,
					)
				: [],
	);

	/** Clears active drag and resize previews. */
	function clearInteraction() {
		setDragPreview(null);
		setLiveResize(null);
		liveResizeRef.current = null;
		resizeStartRef.current = null;
		setResizeStart(null);
	}

	/** Commits geometry, clears transient interactions, and persists the result. */
	function commitLayout(layout: DashboardLayout, referenceWidth: number) {
		clearInteraction();
		setSaved({ layout, referenceWidth });
		persistLayout(storageKey, layout, referenceWidth);
	}

	/** Commits a drag position for one module. */
	const updatePosition = (moduleId: string) => (requested: ModulePosition) => {
		const next = resolveModulePosition(moduleId, requested, positions, bounds);
		commitLayout(next, viewport.width);
	};
	/** Previews a resize against the layout captured when resizing began. */
	const updateResize =
		(moduleId: string) => (requested: ModulePosition, direction: string) => {
			const baseline =
				resizeStartRef.current?.moduleId === moduleId
					? resizeStartRef.current.layout
					: positions;
			const next = resizeWithNeighbors(
				moduleId,
				requested,
				direction,
				baseline,
				bounds,
			);
			liveResizeRef.current = next;
			setLiveResize(next);
		};
	/** Stores the proposed drag position for affected-module highlighting. */
	const previewMove = (moduleId: string) => (position: ModulePosition) =>
		setDragPreview({ moduleId, position });
	/** Clears the active drag preview. */
	const clearDragPreview = () => setDragPreview(null);
	/** Captures the starting layout and clears any drag preview. */
	const beginResize = (moduleId: string) => () => {
		setDragPreview(null);
		const snapshot = { moduleId, layout: positions };
		resizeStartRef.current = snapshot;
		setResizeStart(snapshot);
		liveResizeRef.current = null;
		setLiveResize(null);
	};
	/** Commits the final resize geometry. */
	const endResize = () => {
		commitLayout(liveResizeRef.current ?? positions, viewport.width);
	};
	/** Captures saved geometry rather than viewport-specific packing. */
	const getLayoutSnapshot = (): LayoutSnapshot => ({
		version: 1,
		referenceWidth: saved.referenceWidth,
		layout: Object.fromEntries(
			Object.entries(committed).map(([id, p]) => [id, { ...p }]),
		),
	});
	/** Validates and commits an imported layout snapshot. */
	const applyLayoutSnapshot = (input: LayoutSnapshot): LayoutSnapshot => {
		const snapshot = parseLayoutSnapshot(input);
		if (!snapshot)
			throw new Error("Cannot load an invalid layout configuration.");
		commitLayout(snapshot.layout, snapshot.referenceWidth);
		return snapshot;
	};
	/** Adds a module using the current viewport width. */
	const addModule = (kind: ModuleKind_t): string => {
		// Place additions in the current viewport, including narrow layouts.
		const result = addDashboardModule(positions, kind, viewport.width);
		commitLayout(result.layout, viewport.width);
		return result.id;
	};
	/** Removes a module and persists the resulting layout. */
	const removeModule = (id: string) => {
		commitLayout(removeDashboardModule(committed, id), saved.referenceWidth);
	};
	/** Restores and persists the default module arrangement. */
	const resetLayout = () => {
		commitLayout(createInitialLayout(), DEFAULT_SURFACE.width);
	};

	return {
		positions,
		bounds,
		affectedModuleIds,
		updatePosition,
		updateResize,
		previewMove,
		clearDragPreview,
		beginResize,
		endResize,
		resetLayout,
		getLayoutSnapshot,
		applyLayoutSnapshot,
		addModule,
		removeModule,
	};
}
