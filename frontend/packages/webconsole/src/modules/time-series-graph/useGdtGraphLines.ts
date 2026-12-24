import { useEffect, useState } from "react";
import { GDT, type GlobalDataTable } from "@river-dash/global-data-source";
import type { Transport } from "@river-dash/global-data-source/network_stream";
import { gdtPathKey, listSchemaFields } from "../../data/gdt/gdtBinding";
import { getGdtBindingHub } from "../../data/gdt/gdtBindingHub";
import { GDT_FIELD_KIND } from "../../data/gdt/gdtFieldTypes";
import type { GraphPoint, GraphSeries } from "./types";
import { GRAPH_PALETTE, type GdtGraphLine } from "./graphSettings";
import { GDT_VALUE_STATUS } from "../../config/gdtEnums";

const MAX_POINTS = 3601;
const HISTORY_MS = 3_600_000;

/** Append point. */
export function appendPoint(
	previous: readonly GraphPoint[],
	point: GraphPoint,
	resume = false,
): GraphPoint[] {
	const last = previous.at(-1);
	if (resume && last && point.timestamp <= last.timestamp) return [point];
	if (last && point.timestamp < last.timestamp) return [...previous];
	const next =
		last && (resume || (last.timestamp === point.timestamp && last.breakBefore))
			? { ...point, breakBefore: true }
			: point;
	const base =
		last?.timestamp === point.timestamp ? previous.slice(0, -1) : previous;
	return [
		...base
			.filter((entry) => entry.timestamp >= point.timestamp - HISTORY_MS)
			.slice(-(MAX_POINTS - 1)),
		next,
	];
}

interface LiveGraphState {
	readonly configKey: string;
	readonly series: Readonly<Record<string, readonly GraphPoint[]>>;
	readonly statuses: Readonly<Record<string, string>>;
}

/** Subscribe each configured graph line directly to its selected GDT topic. */
export function useGdtGraphLines(
	lines: readonly GdtGraphLine[],
	table: GlobalDataTable<Transport> = GDT,
): {
	series: GraphSeries[];
	statuses: Readonly<Record<string, string>>;
} {
	const configKey = JSON.stringify(lines);
	const hub = getGdtBindingHub(table);
	const [liveState, setLiveState] = useState<LiveGraphState>({
		configKey: "",
		series: {},
		statuses: {},
	});
	const currentState =
		liveState.configKey === configKey ? liveState : undefined;

	useEffect(() => {
		const configuredLines = JSON.parse(configKey) as GdtGraphLine[];
		const histories = new Map<string, GraphPoint[]>();
		const gaps = new Set<string>();
		const unsubscribers = configuredLines.flatMap((line) => {
			const binding = line.binding;
			if (!binding) return [];
			return [
				hub.subscribeBinding(binding, (state, result) => {
					let status: string = state.status;
					let points: GraphPoint[] | undefined;
					if (state.status === GDT_VALUE_STATUS.Ready) {
						if (result?.status !== GDT_VALUE_STATUS.Ready) {
							status = result?.status ?? GDT_VALUE_STATUS.Unavailable;
						} else if (
							result.field.kind === GDT_FIELD_KIND.Number &&
							typeof result.field.value === "number"
						) {
							const point = {
								timestamp: state.timestamp.epochMilliseconds,
								value: result.field.value,
							};
							points = appendPoint(
								histories.get(line.id) ?? [],
								point,
								gaps.delete(line.id),
							);
							histories.set(line.id, points);
						} else status = GDT_VALUE_STATUS.Unavailable;
					}
					if (status !== GDT_VALUE_STATUS.Ready && histories.has(line.id))
						gaps.add(line.id);
					setLiveState((current) => {
						const base =
							current.configKey === configKey
								? current
								: { configKey, series: {}, statuses: {} };
						return {
							...base,
							statuses: { ...base.statuses, [line.id]: status },
							series: points
								? { ...base.series, [line.id]: points }
								: base.series,
						};
					});
				}),
			];
		});
		return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
	}, [configKey, hub]);

	const series = lines.flatMap((line, index) => {
		const binding = line.binding;
		if (!binding) return [];
		const fieldLabel =
			listSchemaFields(binding.manualSchema).find(
				(field) => field.pathKey === gdtPathKey(binding.fieldPath),
			)?.label ?? "Value";
		return [
			{
				channel: `gdt-line:${line.id}`,
				displayName: `${binding.topicName} · ${fieldLabel}`,
				unit: binding.unit,
				color: GRAPH_PALETTE[index % GRAPH_PALETTE.length],
				points: [...(currentState?.series[line.id] ?? [])],
			},
		];
	});
	const statuses = Object.fromEntries(
		lines.map((line) => [
			line.id,
			currentState?.statuses[line.id] ??
				(line.binding ? GDT_VALUE_STATUS.Waiting : GDT_VALUE_STATUS.NotSet),
		]),
	);
	return { series, statuses };
}
