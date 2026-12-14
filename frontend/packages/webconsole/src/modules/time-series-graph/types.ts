export interface GraphPoint {
	readonly timestamp: number;
	readonly value: number;
	readonly breakBefore?: boolean;
}

/** Supported trace rendering styles stored in graph settings. */
export const GRAPH_LINE_STYLE = {
	Solid: "solid",
	Dash: "dash",
	Dot: "dot",
	DashDot: "dash-dot",
} as const;
export type GraphLineStyle_t =
	(typeof GRAPH_LINE_STYLE)[keyof typeof GRAPH_LINE_STYLE];

export interface GraphSeries {
	channel: string;
	/** Optional human-readable label, separate from the stable settings key. */
	displayName?: string;
	unit: string;
	color: string;
	lineStyle?: GraphLineStyle_t;
	points: readonly GraphPoint[];
}
