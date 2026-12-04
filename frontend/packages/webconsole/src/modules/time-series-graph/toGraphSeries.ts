import type { DataSnapshot, NumericChannel } from "../../data/types";
import { GRAPH_PALETTE } from "./graphSettings";
import type { GraphLineStyle, GraphSeries } from "./types";

// Preserve the previous default appearance, without encoding style in the source.
const defaultStyles: readonly GraphLineStyle[] = [
	"solid",
	"dash",
	"solid",
	"dash",
	"dot",
	"dash-dot",
	"dot",
	"dash-dot",
];

/** Only numeric channels can be plotted; historical points keep source timestamps. */
export function toGraphSeries(snapshot: DataSnapshot): GraphSeries[] {
	return snapshot.channels
		.filter((channel): channel is NumericChannel => channel.kind === "number" && !channel.ambiguousLabel)
		.map((channel, index) => ({
			channel: channel.id,
			unit: channel.unit,
			color: GRAPH_PALETTE[index % GRAPH_PALETTE.length],
			lineStyle: defaultStyles[index % defaultStyles.length],
			points: channel.samples,
		}));
}
