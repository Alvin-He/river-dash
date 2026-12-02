export interface GraphPoint {
	readonly timestamp: number;
	readonly value: number;
	readonly breakBefore?: boolean;
}

export type GraphLineStyle = "solid" | "dash" | "dot" | "dash-dot";

export interface GraphSeries {
	channel: string;
	unit: string;
	color: string;
	lineStyle?: GraphLineStyle;
	points: readonly GraphPoint[];
}

