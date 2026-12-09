import { useEffect, useState } from "react";
import { subscribeToGdtTopic } from "@river-dash/global-data-source/topic_subscription";
import { getGdtFieldValue, gdtSchemasMatch } from "../../data/gdtBinding";
import type { TelemetryDisplayRow } from "./telemetrySettings";

export interface GdtTelemetryRowValue {
	readonly status: string;
	readonly value?: number | string;
	readonly receivedAtMs?: number;
	readonly kind?: "number" | "text";
}

interface GdtTelemetrySnapshot {
	readonly configKey: string;
	readonly values: Readonly<Record<string, GdtTelemetryRowValue>>;
}

/** Subscribe to each configured field, including topics declared later. */
export function useGdtTelemetryRows(rows: readonly TelemetryDisplayRow[]) {
	const configKey = JSON.stringify(rows);
	const [snapshot, setSnapshot] = useState<GdtTelemetrySnapshot>({ configKey: "", values: {} });
	const values = snapshot.configKey === configKey ? snapshot.values : {};

	useEffect(() => {
		const configuredRows = JSON.parse(configKey) as TelemetryDisplayRow[];
		const unsubscribers = configuredRows.map((row) => subscribeToGdtTopic(
			row.binding.topicName,
			(state) => {
				setSnapshot((current) => {
					const base = current.configKey === configKey
						? current.values
						: Object.fromEntries(configuredRows.map(({ id }) => [id, { status: "waiting" } satisfies GdtTelemetryRowValue]));
					if (state.status !== "ready") {
						return {
							configKey,
							values: {
								...base,
								[row.id]: { ...base[row.id], status: state.status },
							},
						};
					}
					if (!gdtSchemasMatch(row.binding.manualSchema, state.info.declaration)) {
						return { configKey, values: { ...base, [row.id]: { status: "schema-mismatch" } } };
					}
					const field = getGdtFieldValue(state.info, state.data, row.binding.fieldPath);
					return {
						configKey,
						values: {
							...base,
							[row.id]: {
								status: "ready",
								...(field?.value !== undefined ? { value: field.value } : {}),
								...(field ? { kind: field.kind } : {}),
								receivedAtMs: Date.now(),
							},
						},
					};
				});
			},
		));
		return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
	}, [configKey]);

	return values;
}
