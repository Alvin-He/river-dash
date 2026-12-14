/** Pixel geometry relative to the dashboard module surface. */
export interface ModulePosition {
	x: number;
	y: number;
	width: number;
	height: number;
}

/** Geometry is in CSS pixels relative to the actual scrollable module surface. */
export const MODULE_GAP = 16;
export const MIN_WIDTH = 260;
export const MIN_SURFACE_WIDTH = 420;
const MIN_MODULE_WIDTH = 300;
const ORTHOGONAL_SNAP_DISTANCE = 64;

/** Edge directions used by move and resize calculations. */
const RESIZE_DIRECTION = {
	Left: "left",
	Right: "right",
	Top: "top",
	Bottom: "bottom",
} as const;
type ResizeDirection_t =
	(typeof RESIZE_DIRECTION)[keyof typeof RESIZE_DIRECTION];

/** Stable identifiers for the dashboard's registered module kinds. */
export const MODULE_KIND = {
	Pressure: "pressure",
	Telemetry: "telemetry",
	Pid: "pid",
	Controls: "controls",
	Events: "events",
	Graphs: "graphs",
} as const;
export type ModuleKind_t = (typeof MODULE_KIND)[keyof typeof MODULE_KIND];

/** Content region of a 1920 x 1080 (16:9) dashboard, after 16px canvas padding on each side. */
export const DEFAULT_SURFACE = { width: 1888, height: 1048 };
const MIN_HEIGHT = 150;
const MIN_HEIGHT_BY_MODULE: Partial<Record<ModuleKind_t, number>> = {
	[MODULE_KIND.Telemetry]: 190,
	[MODULE_KIND.Graphs]: 280,
};
const SNAP_DISTANCE = 32;
const ALIGN_DISTANCE = 12;

export type DashboardLayout = Record<string, ModulePosition>;
export type SurfaceBounds = { width: number; height: number };
export interface SnapTarget {
	moduleId: string;
}

const defaults: DashboardLayout = {
	[MODULE_KIND.Pressure]: { x: 0, y: 0, width: 350, height: 260 },
	[MODULE_KIND.Telemetry]: { x: 356, y: 0, width: 350, height: 340 },
	[MODULE_KIND.Pid]: { x: 356, y: 356, width: 350, height: 250 },
	[MODULE_KIND.Controls]: { x: 722, y: 0, width: 350, height: 410 },
	[MODULE_KIND.Events]: { x: 722, y: 426, width: 350, height: 220 },
	[MODULE_KIND.Graphs]: { x: 1088, y: 0, width: 560, height: 420 },
};

export const MAX_MODULES_PER_KIND = 8;

/** Supported dashboard modules, labels, and instance limits. Operational panels are single-instance. */
export const MODULE_CATALOG = [
	{ kind: MODULE_KIND.Pressure, label: "Stand simulator", limit: 1 },
	{
		kind: MODULE_KIND.Telemetry,
		label: "Telemetry overview",
		limit: MAX_MODULES_PER_KIND,
	},
	{ kind: MODULE_KIND.Pid, label: "P&ID", limit: 1 },
	{
		kind: MODULE_KIND.Controls,
		label: "Stand controls / monitoring",
		limit: 1,
	},
	{ kind: MODULE_KIND.Events, label: "Communication log", limit: 1 },
	{
		kind: MODULE_KIND.Graphs,
		label: "Time series graph",
		limit: MAX_MODULES_PER_KIND,
	},
] as const;
/** Module types that support multiple saved instances. */
export const REPEATABLE_MODULE_KIND = {
	Graphs: MODULE_KIND.Graphs,
	Telemetry: MODULE_KIND.Telemetry,
} as const;
export type RepeatableModuleKind_t =
	(typeof REPEATABLE_MODULE_KIND)[keyof typeof REPEATABLE_MODULE_KIND];
export const moduleIds = MODULE_CATALOG.map(({ kind }) => kind);
export type ManagedModule = { id: string; kind: ModuleKind_t; label: string };

const REPEATABLE_MODULE_ID_PATTERN = /^([a-z]+)(?:-([1-9][0-9]{0,2}))?$/;

/** Returns the repeatable module kind encoded in an instance ID. */
export function repeatableModuleKind(
	id: string,
): RepeatableModuleKind_t | null {
	const match = REPEATABLE_MODULE_ID_PATTERN.exec(id);
	if (!match) return null;
	if (match[1] === MODULE_KIND.Graphs) return MODULE_KIND.Graphs;
	if (match[1] === MODULE_KIND.Telemetry) return MODULE_KIND.Telemetry;
	return null;
}

/** Resolves a module or repeatable instance ID to its registered kind. */
export function moduleKind(id: string): ModuleKind_t | null {
	return (
		repeatableModuleKind(id) ??
		MODULE_CATALOG.find((item) => item.kind === id)?.kind ??
		null
	);
}

/** Returns module instances with their display labels. */
export function listModules(layout: DashboardLayout): ManagedModule[] {
	return Object.keys(layout).flatMap((id) => {
		const kind = moduleKind(id);
		const entry = MODULE_CATALOG.find((item) => item.kind === kind);
		if (!entry) return [];
		const suffix = id.slice(entry.kind.length);
		const number = suffix ? Number(suffix.slice(1)) + 1 : 1;
		const label = entry.limit > 1 ? `${entry.label} ${number}` : entry.label;
		return [{ id, kind: entry.kind, label }];
	});
}

/** Place new modules in the first non-overlapping opening; extend the scroll area when full. */
export function addDashboardModule(
	layout: DashboardLayout,
	kind: ModuleKind_t,
	width: number,
): { layout: DashboardLayout; id: string } {
	const entry = MODULE_CATALOG.find((item) => item.kind === kind);
	if (!entry) throw new Error("Unknown module type.");
	const count = Object.keys(layout).filter(
		(id) => moduleKind(id) === kind,
	).length;
	if (count >= entry.limit)
		throw new Error(`${entry.label}: maximum ${entry.limit} instance(s).`);
	let id: string = kind;
	for (let number = 1; Object.hasOwn(layout, id); number++)
		id = `${kind}-${number}`;
	const availableWidth = Math.max(MIN_SURFACE_WIDTH, Math.floor(width));
	const { width: defaultWidth, height } = defaults[kind];
	const size = { width: defaultWidth, height };
	size.width = Math.min(size.width, availableWidth);
	const entries = Object.values(layout);
	const xs = [
		...new Set([
			0,
			...entries.flatMap((p) => [p.x, p.x + p.width + MODULE_GAP]),
		]),
	].sort((a, b) => a - b);
	const ys = [
		...new Set([
			0,
			...entries.flatMap((p) => [p.y, p.y + p.height + MODULE_GAP]),
		]),
	].sort((a, b) => a - b);
	let candidate: ModulePosition | undefined;
	for (const y of ys) {
		for (const x of xs) {
			const proposed = { x, y, ...size };
			if (
				x + size.width > availableWidth ||
				entries.some((p) => overlapsWithGap(proposed, p))
			)
				continue;
			candidate = proposed;
			break;
		}
		if (candidate) break;
	}
	// The canvas scrolls vertically and therefore doesn't need a fixed bottom bound.
	candidate ??= {
		x: 0,
		y: Math.max(0, ...entries.map((p) => p.y + p.height + MODULE_GAP)),
		...size,
	};
	return { id, layout: { ...layout, [id]: candidate } };
}

/** Removes a registered module instance from the layout. */
export function removeDashboardModule(
	layout: DashboardLayout,
	id: string,
): DashboardLayout {
	if (!moduleKind(id) || !Object.hasOwn(layout, id))
		throw new Error("Module is not present in the layout.");
	const next = { ...layout };
	delete next[id];
	return next;
}
/** Returns the minimum height for a module instance. */
export function minHeightFor(id: string): number {
	const kind = repeatableModuleKind(id) ?? moduleKind(id);
	return (kind ? MIN_HEIGHT_BY_MODULE[kind] : undefined) ?? MIN_HEIGHT;
}
/** Returns the minimum width for a registered module instance. */
export function minWidthFor(id: string): number {
	const kind = repeatableModuleKind(id) ?? moduleKind(id);
	return kind ? MIN_MODULE_WIDTH : MIN_WIDTH;
}
/** Copies a layout and each module's geometry. */
const copy = (layout: DashboardLayout): DashboardLayout =>
	Object.fromEntries(
		Object.entries(layout).map(([id, geometry]) => [id, { ...geometry }]),
	);
/** Clamps a number between the supplied bounds. */
const clamp = (value: number, min: number, max: number) =>
	Math.min(Math.max(value, min), Math.max(min, max));
/** Checks whether two module positions have identical geometry. */
const close = (a: ModulePosition, b: ModulePosition) =>
	a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;

/** Returns a fresh copy of the default module arrangement. */
export function createInitialLayout(): DashboardLayout {
	return copy(defaults);
}

/** Checks whether finite module geometry fits within the surface bounds. */
export function insideSurface(
	p: ModulePosition,
	bounds: SurfaceBounds = DEFAULT_SURFACE,
): boolean {
	return (
		Object.values(p).every(Number.isFinite) &&
		p.x >= 0 &&
		p.y >= 0 &&
		p.x + p.width <= bounds.width + 0.001 &&
		p.y + p.height <= bounds.height + 0.001
	);
}
/** Checks whether two module rectangles overlap, including the required gap. */
export function overlapsWithGap(a: ModulePosition, b: ModulePosition): boolean {
	return (
		a.x < b.x + b.width + MODULE_GAP &&
		a.x + a.width + MODULE_GAP > b.x &&
		a.y < b.y + b.height + MODULE_GAP &&
		a.y + a.height + MODULE_GAP > b.y
	);
}
/** Checks that all modules fit within bounds and do not overlap. */
export function layoutIsValid(
	layout: DashboardLayout,
	bounds: SurfaceBounds = DEFAULT_SURFACE,
): boolean {
	const entries = Object.entries(layout);
	return (
		entries.every(
			([id, p]) =>
				insideSurface(p, bounds) &&
				p.width >= minWidthFor(id) &&
				p.height >= minHeightFor(id),
		) &&
		entries.every(([, a], index) =>
			entries.slice(index + 1).every(([, b]) => !overlapsWithGap(a, b)),
		)
	);
}

/** Clamps a module's size and position to valid surface bounds. */
function clampMove(
	p: ModulePosition,
	id: string,
	bounds: SurfaceBounds,
): ModulePosition {
	const width = clamp(p.width, minWidthFor(id), bounds.width);
	const height = clamp(p.height, minHeightFor(id), bounds.height);
	return {
		x: clamp(p.x, 0, bounds.width - width),
		y: clamp(p.y, 0, bounds.height - height),
		width,
		height,
	};
}
/** Measures the combined horizontal and vertical distance between positions. */
const distance = (a: ModulePosition, b: ModulePosition) =>
	Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

/** Snap only to *nearby* edges; a distant module must never attract a drag. */
function getSnapResult(
	id: string,
	p: ModulePosition,
	current: DashboardLayout,
	bounds: SurfaceBounds,
) {
	const choices: { target: string; p: ModulePosition; score: number }[] = [];
	/** Handles offer. */
	const offer = (
		target: string,
		x: number,
		y: number,
		thresholdX: number,
		thresholdY: number,
	) => {
		if (
			(p.x === x && p.y === y) ||
			Math.abs(p.x - x) > thresholdX ||
			Math.abs(p.y - y) > thresholdY
		)
			return;
		const next = { ...p, x, y };
		if (insideSurface(next, bounds))
			choices.push({ target, p: next, score: distance(next, p) });
	};
	Object.entries(current).forEach(([otherId, other]) => {
		if (otherId === id) return;
		// Adjacent (left/right, above/below); align to both leading edges or preserve the other axis.
		const left = other.x - p.width - MODULE_GAP;
		const right = other.x + other.width + MODULE_GAP;
		const above = other.y - p.height - MODULE_GAP;
		const below = other.y + other.height + MODULE_GAP;
		offer(otherId, left, other.y, SNAP_DISTANCE, ORTHOGONAL_SNAP_DISTANCE);
		offer(otherId, right, other.y, SNAP_DISTANCE, ORTHOGONAL_SNAP_DISTANCE);
		offer(otherId, other.x, above, ORTHOGONAL_SNAP_DISTANCE, SNAP_DISTANCE);
		offer(otherId, other.x, below, ORTHOGONAL_SNAP_DISTANCE, SNAP_DISTANCE);
		// Single-axis edge snaps must share an edge span, not just one coordinate.
		if (p.y < other.y + other.height && p.y + p.height > other.y) {
			offer(otherId, left, p.y, SNAP_DISTANCE, 0);
			offer(otherId, right, p.y, SNAP_DISTANCE, 0);
		}
		if (p.x < other.x + other.width && p.x + p.width > other.x) {
			offer(otherId, p.x, above, 0, SNAP_DISTANCE);
			offer(otherId, p.x, below, 0, SNAP_DISTANCE);
		}
		// Line up near top edges without also changing horizontal placement.
		if (
			Math.abs(p.x + p.width + MODULE_GAP - other.x) <=
				ORTHOGONAL_SNAP_DISTANCE ||
			Math.abs(other.x + other.width + MODULE_GAP - p.x) <=
				ORTHOGONAL_SNAP_DISTANCE
		) {
			offer(otherId, p.x, other.y, 0, ALIGN_DISTANCE);
		}
	});
	choices.sort((a, b) => a.score - b.score);
	let result = choices[0]?.p ?? p;
	// Surface edge snap has priority over neighbor snap near the canvas origin.
	if (p.y <= SNAP_DISTANCE) result = { ...result, y: 0 };
	if (p.x <= ALIGN_DISTANCE) result = { ...result, x: 0 };
	return {
		position: clampMove(result, id, bounds),
		anchors:
			choices[0] && result.x === choices[0].p.x && result.y === choices[0].p.y
				? [choices[0].target]
				: [],
	};
}

/** Places a neighboring module beyond the resized edge. */
function movedPast(
	a: ModulePosition,
	b: ModulePosition,
	direction: ResizeDirection_t,
): ModulePosition {
	if (direction === RESIZE_DIRECTION.Right)
		return { ...b, x: a.x + a.width + MODULE_GAP };
	if (direction === RESIZE_DIRECTION.Left)
		return { ...b, x: a.x - b.width - MODULE_GAP };
	if (direction === RESIZE_DIRECTION.Bottom)
		return { ...b, y: a.y + a.height + MODULE_GAP };
	return { ...b, y: a.y - b.height - MODULE_GAP };
}
/** Push colliding modules in the provided draft layout; the caller discards it on failure. */
function pushCollisions(
	layout: DashboardLayout,
	sourceId: string,
	direction: ResizeDirection_t,
	bounds: SurfaceBounds,
	fixedId?: string,
	validate = true,
): boolean {
	const queue = [sourceId];
	let operations = 0;
	const maxOperations = Object.keys(layout).length ** 2;
	while (queue.length > 0) {
		if (++operations > maxOperations) return false;
		const id = queue.shift()!;
		for (const [otherId, other] of Object.entries(layout)) {
			if (otherId === id || !overlapsWithGap(layout[id], other)) continue;
			if (otherId === fixedId) return false;
			const updated = movedPast(layout[id], other, direction);
			if (!insideSurface(updated, bounds)) return false;
			layout[otherId] = updated;
			queue.push(otherId);
		}
	}
	return !validate || layoutIsValid(layout, bounds);
}

/** Allow vertical push chains to extend beyond the current scroll height on narrow canvases. */
function pushBounds(
	layout: DashboardLayout,
	bounds: SurfaceBounds,
): SurfaceBounds {
	if (bounds.width >= DEFAULT_SURFACE.width) return bounds;
	const extraHeight = Object.values(layout).reduce(
		(total, p) => total + p.height + MODULE_GAP,
		0,
	);
	return { ...bounds, height: bounds.height + extraHeight };
}

/** Chooses the dominant axis and direction of a requested move. */
function movementDirection(
	old: ModulePosition,
	requested: ModulePosition,
): ResizeDirection_t {
	const dx = requested.x - old.x;
	const dy = requested.y - old.y;
	return Math.abs(dx) >= Math.abs(dy)
		? dx >= 0
			? RESIZE_DIRECTION.Right
			: RESIZE_DIRECTION.Left
		: dy >= 0
			? RESIZE_DIRECTION.Bottom
			: RESIZE_DIRECTION.Top;
}

/** When a chain cannot be pushed, search finite edge-aligned empty positions. */
function nearestFree(
	id: string,
	requested: ModulePosition,
	layout: DashboardLayout,
	bounds: SurfaceBounds,
): ModulePosition | null {
	const xs = new Set([requested.x, 0, bounds.width - requested.width]);
	const ys = new Set([requested.y, 0, bounds.height - requested.height]);
	Object.entries(layout).forEach(([otherId, other]) => {
		if (otherId === id) return;
		[
			other.x,
			other.x - requested.width - MODULE_GAP,
			other.x + other.width + MODULE_GAP,
		].forEach((x) => xs.add(x));
		[
			other.y,
			other.y - requested.height - MODULE_GAP,
			other.y + other.height + MODULE_GAP,
		].forEach((y) => ys.add(y));
	});
	let best: ModulePosition | null = null;
	let bestScore = Number.POSITIVE_INFINITY;
	for (const x of xs)
		for (const y of ys) {
			const p = { ...requested, x, y };
			if (
				!insideSurface(p, bounds) ||
				Object.entries(layout).some(
					([otherId, other]) => otherId !== id && overlapsWithGap(p, other),
				)
			)
				continue;
			const score = distance(requested, p);
			if (score < bestScore) {
				best = p;
				bestScore = score;
			}
		}
	return best;
}

/** Moves a module to the requested position while resolving snaps and collisions. */
export function resolveModulePosition(
	id: string,
	requested: ModulePosition,
	current: DashboardLayout,
	bounds: SurfaceBounds = DEFAULT_SURFACE,
): DashboardLayout {
	if (!current[id]) return current;
	const bounded = clampMove(
		{ ...current[id], x: requested.x, y: requested.y },
		id,
		bounds,
	);
	const snapped = getSnapResult(id, bounded, current, bounds).position;
	const moved = { ...current, [id]: snapped };
	if (
		pushCollisions(
			moved,
			id,
			movementDirection(current[id], snapped),
			pushBounds(current, bounds),
		)
	)
		return moved;
	const free = nearestFree(id, snapped, current, bounds);
	return free ? { ...current, [id]: free } : current;
}

/**
 * Resizing keeps the opposite edge anchored. A growing panel first consumes
 * available neighbor size, then pushes the neighbor/chain if room remains.
 * If that fails, binary-search the largest feasible resize (no rubber-banding).
 */
function requestForEdge(
	original: ModulePosition,
	requested: ModulePosition,
	edge: ResizeDirection_t,
	id: string,
	bounds: SurfaceBounds,
): ModulePosition {
	if (edge === RESIZE_DIRECTION.Right)
		return {
			...original,
			width: clamp(requested.width, minWidthFor(id), bounds.width - original.x),
		};
	if (edge === RESIZE_DIRECTION.Left) {
		const width = clamp(
			requested.width,
			minWidthFor(id),
			original.x + original.width,
		);
		return { ...original, x: original.x + original.width - width, width };
	}
	if (edge === RESIZE_DIRECTION.Bottom)
		return {
			...original,
			height: clamp(
				requested.height,
				minHeightFor(id),
				bounds.height - original.y,
			),
		};
	const height = clamp(
		requested.height,
		minHeightFor(id),
		original.y + original.height,
	);
	return { ...original, y: original.y + original.height - height, height };
}

/** Resizes overlapping neighbors or pushes them to make room for a growing module. */
function growIntoNeighbors(
	id: string,
	target: ModulePosition,
	edge: ResizeDirection_t,
	current: DashboardLayout,
	bounds: SurfaceBounds,
): DashboardLayout | null {
	const next = copy(current);
	next[id] = target;
	if (layoutIsValid(next, bounds)) return next;
	for (const [neighborId, neighbor] of Object.entries(next)) {
		if (neighborId === id || !overlapsWithGap(next[id], neighbor)) continue;
		const minSize =
			edge === RESIZE_DIRECTION.Left || edge === RESIZE_DIRECTION.Right
				? minWidthFor(neighborId)
				: minHeightFor(neighborId);
		const dimension =
			edge === RESIZE_DIRECTION.Left || edge === RESIZE_DIRECTION.Right
				? neighbor.width
				: neighbor.height;
		const shrink = Math.min(
			dimension - minSize,
			Math.max(
				0,
				edge === RESIZE_DIRECTION.Right
					? target.x + target.width + MODULE_GAP - neighbor.x
					: edge === RESIZE_DIRECTION.Left
						? neighbor.x + neighbor.width + MODULE_GAP - target.x
						: edge === RESIZE_DIRECTION.Bottom
							? target.y + target.height + MODULE_GAP - neighbor.y
							: neighbor.y + neighbor.height + MODULE_GAP - target.y,
			),
		);
		let resized = { ...neighbor };
		if (edge === RESIZE_DIRECTION.Right)
			resized = {
				...neighbor,
				x: neighbor.x + shrink,
				width: neighbor.width - shrink,
			};
		if (edge === RESIZE_DIRECTION.Left)
			resized = { ...neighbor, width: neighbor.width - shrink };
		if (edge === RESIZE_DIRECTION.Bottom)
			resized = {
				...neighbor,
				y: neighbor.y + shrink,
				height: neighbor.height - shrink,
			};
		if (edge === RESIZE_DIRECTION.Top)
			resized = { ...neighbor, height: neighbor.height - shrink };
		// Any remaining intersection is resolved by shifting, not reducing below min.
		if (overlapsWithGap(target, resized))
			resized = movedPast(target, resized, edge);
		if (!insideSurface(resized, bounds)) return null;
		next[neighborId] = resized;
		if (!pushCollisions(next, neighborId, edge, bounds, id, false)) return null;
	}
	return layoutIsValid(next, bounds) ? next : null;
}

/** Resizes one module edge and limits growth to the available space. */
function resizeEdge(
	id: string,
	requested: ModulePosition,
	edge: ResizeDirection_t,
	current: DashboardLayout,
	bounds: SurfaceBounds,
): DashboardLayout {
	const original = current[id];
	if (!original) return current;
	const target = requestForEdge(original, requested, edge, id, bounds);
	const grows =
		edge === RESIZE_DIRECTION.Left || edge === RESIZE_DIRECTION.Right
			? target.width > original.width
			: target.height > original.height;
	if (!grows) return { ...current, [id]: target };
	const available = pushBounds(current, bounds);
	const attempt = growIntoNeighbors(id, target, edge, current, available);
	if (attempt) return attempt;
	let low = 0;
	let high = 1;
	let best = current;
	for (let i = 0; i < 18; i++) {
		const fraction = (low + high) / 2;
		const candidate = requestForEdge(
			original,
			{
				...requested,
				width: Math.round(
					original.width + (target.width - original.width) * fraction,
				),
				height: Math.round(
					original.height + (target.height - original.height) * fraction,
				),
			},
			edge,
			id,
			bounds,
		);
		const trial = growIntoNeighbors(id, candidate, edge, current, available);
		if (trial) {
			best = trial;
			low = fraction;
		} else high = fraction;
	}
	return best;
}

/** Resizes a module edge or corner while preserving valid neighboring geometry. */
export function resizeWithNeighbors(
	id: string,
	requested: ModulePosition,
	direction: string,
	current: DashboardLayout,
	bounds: SurfaceBounds = DEFAULT_SURFACE,
): DashboardLayout {
	if (!current[id]) return current;
	// react-rnd calls corners "topLeft", "bottomRight", etc.
	const dir = direction.toLowerCase();
	let result = current;
	if (dir.includes(RESIZE_DIRECTION.Left))
		result = resizeEdge(id, requested, RESIZE_DIRECTION.Left, result, bounds);
	else if (dir.includes(RESIZE_DIRECTION.Right))
		result = resizeEdge(id, requested, RESIZE_DIRECTION.Right, result, bounds);
	if (dir.includes(RESIZE_DIRECTION.Top))
		result = resizeEdge(id, requested, RESIZE_DIRECTION.Top, result, bounds);
	else if (dir.includes(RESIZE_DIRECTION.Bottom))
		result = resizeEdge(id, requested, RESIZE_DIRECTION.Bottom, result, bounds);
	return result;
}

/** Lists modules whose geometry changed, excluding the actively moved module. */
export function findChangedNeighborIds(
	id: string,
	before: DashboardLayout,
	after: DashboardLayout,
): string[] {
	return Object.keys(before).filter(
		(otherId) =>
			otherId !== id &&
			after[otherId] &&
			!close(before[otherId], after[otherId]),
	);
}
/** Returns the neighboring module that the proposed move would snap to. */
export function findMoveGuide(
	id: string,
	p: ModulePosition,
	layout: DashboardLayout,
	bounds: SurfaceBounds = DEFAULT_SURFACE,
): SnapTarget | null {
	if (!layout[id]) return null;
	const [anchor] = getSnapResult(
		id,
		clampMove(p, id, bounds),
		layout,
		bounds,
	).anchors;
	return anchor ? { moduleId: anchor } : null;
}
/** Lists neighboring modules displaced or targeted by a proposed move. */
export function findMoveAffectedModules(
	id: string,
	requested: ModulePosition,
	current: DashboardLayout,
	bounds: SurfaceBounds = DEFAULT_SURFACE,
): string[] {
	const next = resolveModulePosition(id, requested, current, bounds);
	const affected = findChangedNeighborIds(id, current, next);
	const bounded = clampMove(requested, id, bounds);
	const snap = getSnapResult(id, bounded, current, bounds);
	const [target] = snap.anchors;
	if (
		target &&
		!close(snap.position, bounded) &&
		current[id] &&
		next[id] &&
		!close(next[id], current[id]) &&
		close(next[id], snap.position) &&
		!affected.includes(target)
	)
		affected.push(target);
	return affected;
}

/** Keep the desktop arrangement as windows shrink; only reflow if minima prevent it. */
export function fitLayoutToWidth(
	layout: DashboardLayout,
	width: number,
	savedWidth = DEFAULT_SURFACE.width,
): DashboardLayout {
	const safeWidth = Math.max(MIN_SURFACE_WIDTH, Math.floor(width));
	const ordered = Object.entries(layout);
	const candidate = Object.fromEntries(
		ordered.map(([id, p]) => [id, { ...p }]),
	) as DashboardLayout;
	const tallest = Math.max(
		DEFAULT_SURFACE.height,
		...ordered.map(([, p]) => p.y + p.height + MODULE_GAP),
	);
	const referenceWidth = Math.max(
		savedWidth,
		...ordered.map(([, p]) => p.x + p.width),
	);
	if (
		safeWidth >= referenceWidth &&
		layoutIsValid(candidate, { width: safeWidth, height: tallest })
	)
		return candidate;

	// Scale CSS-pixel geometry rather than the DOM: react-rnd retains accurate pointers.
	// Minimum panel sizes remain absolute, so some gaps need to be restored afterward.
	const scale = Math.min(1, safeWidth / referenceWidth);
	const scaled = Object.fromEntries(
		ordered.map(([id, p]) => [
			id,
			{
				x: Math.round(p.x * scale),
				y: Math.round(p.y * scale),
				width: Math.max(minWidthFor(id), Math.round(p.width * scale)),
				height: Math.max(minHeightFor(id), Math.round(p.height * scale)),
			},
		]),
	) as DashboardLayout;

	// Preserve aligned columns/rows and their relative ordering as long as they fit.
	const fitted: DashboardLayout = {};
	let fits = true;
	const visualOrder = [...ordered].sort(
		(a, b) => a[1].y - b[1].y || a[1].x - b[1].x,
	);
	for (const [id, original] of visualOrder) {
		const p = { ...scaled[id] };
		for (const [otherId, other] of Object.entries(fitted)) {
			if (original.x === layout[otherId].x) p.x = other.x;
			if (original.y === layout[otherId].y) p.y = other.y;
		}
		for (let attempts = 0; attempts < ordered.length; attempts++) {
			const conflict = Object.entries(fitted).find(([, other]) =>
				overlapsWithGap(p, other),
			);
			if (!conflict) break;
			const [otherId, other] = conflict;
			const before = layout[otherId];
			const rightOf = original.x >= before.x + before.width + MODULE_GAP;
			const below = original.y >= before.y + before.height + MODULE_GAP;
			const dx = other.x + other.width + MODULE_GAP - p.x;
			const dy = other.y + other.height + MODULE_GAP - p.y;
			if (rightOf && (!below || dx <= dy)) p.x += dx;
			else if (below) p.y += dy;
			else {
				fits = false;
				break;
			}
		}
		if (
			!fits ||
			p.x + p.width > safeWidth ||
			Object.values(fitted).some((other) => overlapsWithGap(p, other))
		) {
			fits = false;
			break;
		}
		fitted[id] = p;
	}
	if (
		fits &&
		layoutIsValid(fitted, {
			width: safeWidth,
			height: requiredSurfaceHeight(fitted),
		})
	)
		return fitted;

	// Beyond the minimum width, preserve usable panel sizes and scroll vertically.
	const packed: DashboardLayout = {};
	let x = 0,
		y = 0,
		rowHeight = 0;
	for (const [id] of ordered) {
		const p = scaled[id];
		const panelWidth = Math.min(p.width, safeWidth);
		if (x > 0 && x + panelWidth > safeWidth) {
			x = 0;
			y += rowHeight + MODULE_GAP;
			rowHeight = 0;
		}
		packed[id] = { x, y, width: panelWidth, height: p.height };
		x += panelWidth + MODULE_GAP;
		rowHeight = Math.max(rowHeight, p.height);
	}
	return packed;
}

/** Returns enough scrollable height to contain every module. */
export function requiredSurfaceHeight(
	layout: DashboardLayout,
	minimumHeight = DEFAULT_SURFACE.height,
): number {
	return Math.max(
		minimumHeight,
		...Object.values(layout).map((p) => p.y + p.height + MODULE_GAP),
	);
}

/** Ignore malformed or partial persisted geometry. Never use it directly as render state. */
export function parseSavedLayout(raw: unknown): DashboardLayout | null {
	if (!raw || typeof raw !== "object") return null;
	const value = raw as {
		version?: number;
		layout?: Record<string, ModulePosition>;
	};
	if (value.version !== 1 || !value.layout || typeof value.layout !== "object")
		return null;
	const next: DashboardLayout = {};
	const ids = Object.keys(value.layout);
	if (
		Array.isArray(value.layout) ||
		ids.some((id) => !moduleKind(id)) ||
		MODULE_CATALOG.some(
			({ kind, limit }) =>
				ids.filter((id) => moduleKind(id) === kind).length > limit,
		)
	)
		return null;
	for (const id of ids) {
		const p = value.layout[id];
		if (
			!p ||
			![p.x, p.y, p.width, p.height].every(Number.isFinite) ||
			p.width < minWidthFor(id) ||
			p.height < minHeightFor(id) ||
			p.x < 0 ||
			p.y < 0
		)
			return null;
		next[id] = { x: p.x, y: p.y, width: p.width, height: p.height };
	}
	return next;
}
