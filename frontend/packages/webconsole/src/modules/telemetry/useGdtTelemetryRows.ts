import { useEffect, useState } from "react";
import { subscribeToGdtTopic } from "@river-dash/global-data-source/topic_subscription";
import { getGdtFieldValue, gdtSchemasMatch } from "../../data/gdt/gdtBinding";
import type { NumericTextKind_t } from "../../data/telemetry/types";
import type { TelemetryDisplayRow } from "./telemetrySettings";
import { GDT_VALUE_STATUS } from "../../config/gdtEnums";

export interface GdtTelemetryRowValue {
	readonly status: string;
	readonly value?: number | string;
	readonly receivedAtMs?: number;
	readonly kind?: NumericTextKind_t;
}

interface GdtTelemetrySnapshot {
	readonly configKey: string;
	readonly values: Readonly<Record<string, GdtTelemetryRowValue>>;
}

/** Subscribe to each configured field, including topics declared later. */
export function useGdtTelemetryRows(rows: readonly TelemetryDisplayRow[]) {
	const configKey = JSON.stringify(rows);
	const [snapshot, setSnapshot] = useState<GdtTelemetrySnapshot>({
		configKey: "",
		values: {},
	});
	const values = snapshot.configKey === configKey ? snapshot.values : {};

	useEffect(() => {
		const configuredRows = JSON.parse(configKey) as TelemetryDisplayRow[];
		const unsubscribers = configuredRows.map((row) =>
			subscribeToGdtTopic(row.binding.topicName, (state) => {
				let next: GdtTelemetryRowValue = { status: state.status };
				if (state.status === GDT_VALUE_STATUS.Ready) {
					if (
						!gdtSchemasMatch(row.binding.manualSchema, state.info.declaration)
					) {
						next = { status: GDT_VALUE_STATUS.SchemaMismatch };
					} else {
						const field = getGdtFieldValue(
							state.info,
							state.data,
							row.binding.fieldPath,
						);
						next =
							field?.value !== undefined
								? {
										status: "ready",
										value: field.value,
										kind: field.kind,
										receivedAtMs: Date.now(),
									}
								: { status: GDT_VALUE_STATUS.Unavailable };
					}
				}
				setSnapshot((current) => {
					const base = current.configKey === configKey ? current.values : {};
					return { configKey, values: { ...base, [row.id]: next } };
				});
			}),
		);
		return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
	}, [configKey]);

	return values;
}
