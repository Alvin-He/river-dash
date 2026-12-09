import { useEffect, useState } from "react";
import { subscribeToGdtTopic } from "@river-dash/global-data-source/topic_subscription";
import { getGdtFieldValue, gdtSchemasMatch, listSchemaFields } from "../../data/gdtBinding";
import type { GraphPoint, GraphSeries } from "./types";
import { GRAPH_PALETTE, type GdtGraphLine } from "./graphSettings";

const MAX_POINTS = 3601;
const HISTORY_MS = 3_600_000;

function appendPoint(previous: readonly GraphPoint[], point: GraphPoint): GraphPoint[] {
	const last = previous.at(-1);
	if (last && point.timestamp < last.timestamp) return [...previous];
	const base = last?.timestamp === point.timestamp ? previous.slice(0, -1) : previous;
	return [
		...base.filter((entry) => entry.timestamp >= point.timestamp - HISTORY_MS).slice(-(MAX_POINTS - 1)),
		point,
	];
}

interface LiveGraphState {
	readonly configKey: string;
	readonly series: Readonly<Record<string, readonly GraphPoint[]>>;
	readonly statuses: Readonly<Record<string, string>>;
}

/** Subscribe each configured graph line directly to its selected GDT topic. */
export function useGdtGraphLines(lines: readonly GdtGraphLine[]): {
	series: GraphSeries[];
	statuses: Readonly<Record<string, string>>;
} {
	const configKey = JSON.stringify(lines);
	const [liveState, setLiveState] = useState<LiveGraphState>({ configKey: "", series: {}, statuses: {} });
	const currentState = liveState.configKey === configKey ? liveState : undefined;

	useEffect(() => {
		const configuredLines = JSON.parse(configKey) as GdtGraphLine[];
		const histories = new Map<string, GraphPoint[]>();
		const unsubscribers = configuredLines.flatMap((line) => {
			const binding = line.binding;
			if (!binding) return [];
			return [subscribeToGdtTopic(binding.topicName, (state) => {
				setLiveState((current) => {
					const base = current.configKey === configKey
						? current
						: { configKey, series: {}, statuses: {} };
					const statuses = { ...base.statuses, [line.id]: state.status };
					if (state.status !== "ready") return { ...base, statuses };
					if (!gdtSchemasMatch(binding.manualSchema, state.info.declaration)) {
						statuses[line.id] = "schema-mismatch";
						return { ...base, statuses };
					}
					const field = getGdtFieldValue(state.info, state.data, binding.fieldPath);
					if (field?.kind !== "number" || typeof field.value !== "number") return { ...base, statuses };
					const point = { timestamp: state.timestamp.epochMilliseconds, value: field.value };
					const points = appendPoint(histories.get(line.id) ?? [], point);
					histories.set(line.id, points);
					return { ...base, statuses, series: { ...base.series, [line.id]: points } };
				});
			})];
		});
		return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
	}, [configKey]);

	const series = lines.flatMap((line, index) => {
		if (!line.binding) return [];
		const fieldLabel = listSchemaFields(line.binding.manualSchema)
			.find((field) => JSON.stringify(field.path) === JSON.stringify(line.binding?.fieldPath))?.label ?? "Value";
		return [{
			channel: `gdt-line:${line.id}`,
			displayName: `${line.binding.topicName} · ${fieldLabel}`,
			unit: line.binding.unit,
			color: GRAPH_PALETTE[index % GRAPH_PALETTE.length],
			points: [...(currentState?.series[line.id] ?? [])],
		}];
	});
	const statuses = Object.fromEntries(lines.map((line) => [
		line.id,
		currentState?.statuses[line.id] ?? (line.binding ? "waiting" : "not-set"),
	]));
	return { series, statuses };
}
