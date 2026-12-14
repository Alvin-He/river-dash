import {
	GRAPH_LINE_STYLE,
	type GraphLineStyle_t,
	type GraphPoint,
	type GraphSeries,
} from "./types";

export const MILLISECONDS_PER_SECOND = 1000;

export interface GraphScale {
	minimum: number;
	maximum: number;
	interval: number;
	ticks: number[];
}

export interface AxisRange {
	minimum: number;
	maximum: number;
}

export interface TimeTick {
	position: number;
	label: string;
}

/** Latest publisher time across all available numeric series, including zero. */
export function getLatestSampleTime(
	series: readonly GraphSeries[],
): number | undefined {
	let latest: number | undefined;
	for (const { points } of series) {
		const timestamp = points.at(-1)?.timestamp;
		if (timestamp !== undefined && Number.isFinite(timestamp))
			latest = latest === undefined ? timestamp : Math.max(latest, timestamp);
	}
	return latest;
}

/** Multipliers used to choose readable graph tick intervals. */
const NICE_INTERVALS = [1, 2, 2.5, 5, 10] as const;

/** Returns nice interval. */
function getNiceInterval(rawInterval: number): number {
	if (!Number.isFinite(rawInterval) || rawInterval <= 0) return 1;
	const magnitude = 10 ** Math.floor(Math.log10(rawInterval));
	const normalized = rawInterval / magnitude;
	return (
		(NICE_INTERVALS.find((value) => value >= normalized) ?? 10) * magnitude
	);
}

/** Creates ticks. */
function createTicks(
	minimum: number,
	maximum: number,
	interval: number,
): number[] {
	const ticks: number[] = [];
	const first =
		Math.ceil((minimum - interval / 1_000_000) / interval) * interval;
	for (
		let value = first;
		value <= maximum + interval / 1_000_000 && ticks.length < 24;
		value += interval
	) {
		ticks.push(Number(value.toPrecision(12)));
	}
	return ticks;
}

/** Auto-fit includes zero by default. The user may override this with a manual Y range. */
export function getGraphScale(
	points: readonly GraphPoint[],
	targetIntervals = 5,
): GraphScale {
	let minimum = 0;
	let maximum = 0;
	for (const point of points) {
		if (!Number.isFinite(point.value)) continue;
		minimum = Math.min(minimum, point.value);
		maximum = Math.max(maximum, point.value);
	}
	const interval = getNiceInterval((maximum - minimum || 1) / targetIntervals);
	const lower = Math.floor(minimum / interval) * interval;
	const upper = Math.ceil(maximum / interval) * interval || interval;
	return {
		minimum: lower,
		maximum: upper,
		interval,
		ticks: createTicks(lower, upper, interval),
	};
}

/** Returns manual graph scale. */
export function getManualGraphScale(
	range: AxisRange,
	targetIntervals = 5,
): GraphScale {
	const interval = getNiceInterval(
		(range.maximum - range.minimum) / targetIntervals,
	);
	return {
		...range,
		interval,
		ticks: createTicks(range.minimum, range.maximum, interval),
	};
}

/** Positive amount pans the displayed Y range upward; negative pans downward. */
export function panYRange(range: AxisRange, fraction: number): AxisRange {
	const span = range.maximum - range.minimum;
	const shift = Math.max(-1e9, Math.min(1e9, span * fraction));
	return { minimum: range.minimum + shift, maximum: range.maximum + shift };
}

/** Factor below one zooms in, above one zooms out around the view midpoint. */
export function zoomYRange(range: AxisRange, factor: number): AxisRange {
	const center = (range.minimum + range.maximum) / 2;
	const halfSpan = Math.max(
		5e-7,
		Math.min(1e9, ((range.maximum - range.minimum) * factor) / 2),
	);
	return { minimum: center - halfSpan, maximum: center + halfSpan };
}

/** Handles points in time range. */
export function pointsInTimeRange(
	points: readonly GraphPoint[],
	start: number,
	end: number,
): GraphPoint[] {
	// Include the immediate neighbors so traces cross the time-window boundaries smoothly.
	const selected: GraphPoint[] = [];
	// Histories are ordered by timestamp. Seek directly to the display window
	// instead of rescanning the full retained history for every graph render.
	let low = 0;
	let high = points.length;
	while (low < high) {
		const middle = low + Math.floor((high - low) / 2);
		if (points[middle].timestamp < start) low = middle + 1;
		else high = middle;
	}
	let first = low - 1;
	while (
		first >= 0 &&
		(!Number.isFinite(points[first].timestamp) ||
			!Number.isFinite(points[first].value))
	)
		first -= 1;
	if (first >= 0) selected.push(points[first]);
	for (let i = low; i < points.length; i += 1) {
		const point = points[i];
		if (!Number.isFinite(point.timestamp) || !Number.isFinite(point.value))
			continue;
		if (point.timestamp <= end) {
			selected.push(point);
		} else {
			selected.push(point);
			break;
		}
	}
	return selected;
}

/** Keep explicitly unavailable intervals out of rendered traces. */
export function splitGraphSegments(
	points: readonly GraphPoint[],
): GraphPoint[][] {
	const segments: GraphPoint[][] = [];
	for (const point of points) {
		if (!segments.length || point.breakBefore) segments.push([]);
		segments[segments.length - 1].push(point);
	}
	return segments;
}

/** Creates polyline points. */
export function createPolylinePoints(
	points: readonly GraphPoint[],
	scale: GraphScale,
	startTime: number,
	endTime: number,
): string {
	if (points.length < 2) return "";
	const timeRange = endTime - startTime || 1;
	const valueRange = scale.maximum - scale.minimum || 1;
	// Reduce excessively dense traces without modifying the stored telemetry history.
	const stride = Math.max(1, Math.floor(points.length / 900));
	const selected = points.filter(
		(_, index) => index % stride === 0 || index === points.length - 1,
	);
	return selected
		.map(({ timestamp, value }) => {
			const x = ((timestamp - startTime) / timeRange) * 100;
			const y = 100 - ((value - scale.minimum) / valueRange) * 100;
			return `${x.toFixed(3)},${y.toFixed(3)}`;
		})
		.join(" ");
}

/** Returns tick position. */
export function getTickPosition(value: number, scale: GraphScale): number {
	return (
		100 - ((value - scale.minimum) / (scale.maximum - scale.minimum || 1)) * 100
	);
}

/** Axis labels are seconds relative to the newest sample in the data source. */
export function getTimeTicks(
	startTime: number,
	endTime: number,
	latestTime: number,
	requestedIntervalSeconds: number | null = null,
): TimeTick[] {
	if (!(endTime > startTime)) return [];
	const durationSeconds = (endTime - startTime) / MILLISECONDS_PER_SECOND;
	const intervalSeconds = Math.max(
		requestedIntervalSeconds ?? getNiceInterval(durationSeconds / 5),
		getNiceInterval(durationSeconds / 12),
	);
	const intervalMs = intervalSeconds * MILLISECONDS_PER_SECOND;
	const first = Math.ceil(startTime / intervalMs) * intervalMs;
	const ticks: TimeTick[] = [];
	for (
		let timestamp = first;
		timestamp <= endTime + 1 && ticks.length < 14;
		timestamp += intervalMs
	) {
		const secondsAgo = (latestTime - timestamp) / MILLISECONDS_PER_SECOND;
		ticks.push({
			position: ((timestamp - startTime) / (endTime - startTime)) * 100,
			label: `${secondsAgo <= 0.05 ? 0 : -Number(secondsAgo.toFixed(secondsAgo < 10 ? 1 : 0))}s`,
		});
	}
	return ticks;
}

/** Formats axis value. */
export function formatAxisValue(value: number, interval: number): string {
	const decimals = interval < 1 ? Math.ceil(-Math.log10(interval)) : 0;
	return value.toFixed(Math.min(decimals, 4));
}

/** Returns stroke dasharray. */
export function getStrokeDasharray(
	lineStyle: GraphLineStyle_t = GRAPH_LINE_STYLE.Solid,
): string | undefined {
	if (lineStyle === GRAPH_LINE_STYLE.Dash) return "8 5";
	if (lineStyle === GRAPH_LINE_STYLE.Dot) return "2 4";
	if (lineStyle === GRAPH_LINE_STYLE.DashDot) return "8 4 2 4";
	return undefined;
}
