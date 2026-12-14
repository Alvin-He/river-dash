import type { DataSnapshot, NumericChannel } from "../../data/telemetry/types";
import { GRAPH_PALETTE } from "./graphSettings";
import {
	GRAPH_LINE_STYLE,
	type GraphLineStyle_t,
	type GraphSeries,
} from "./types";
import { CHANNEL_VALUE_KIND } from "../../data/telemetry/types";

// Preserve the previous default appearance, without encoding style in the source.
const defaultStyles: readonly GraphLineStyle_t[] = [
	GRAPH_LINE_STYLE.Solid,
	GRAPH_LINE_STYLE.Dash,
	GRAPH_LINE_STYLE.Solid,
	GRAPH_LINE_STYLE.Dash,
	GRAPH_LINE_STYLE.Dot,
	GRAPH_LINE_STYLE.DashDot,
	GRAPH_LINE_STYLE.Dot,
	GRAPH_LINE_STYLE.DashDot,
];

/** Only numeric channels can be plotted; historical points keep source timestamps. */
export function toGraphSeries(snapshot: DataSnapshot): GraphSeries[] {
	return snapshot.channels
		.filter(
			(channel): channel is NumericChannel =>
				channel.kind === CHANNEL_VALUE_KIND.Number,
		)
		.map((channel, index) => ({
			channel: channel.id,
			unit: channel.unit,
			color: GRAPH_PALETTE[index % GRAPH_PALETTE.length],
			lineStyle: defaultStyles[index % defaultStyles.length],
			points: channel.samples,
		}));
}
