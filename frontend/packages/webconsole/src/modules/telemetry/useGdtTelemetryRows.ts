import { useEffect, useState } from "react";
import { GDT, type GlobalDataTable } from "@river-dash/global-data-source";
import type { Transport } from "@river-dash/global-data-source/network_stream";
import type { NumericTextKind_t } from "../../data/gdt/gdtFieldTypes";
import { getGdtBindingHub } from "../../data/gdt/gdtBindingHub";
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
export function useGdtTelemetryRows(
	rows: readonly TelemetryDisplayRow[],
	table: GlobalDataTable<Transport> = GDT,
) {
	const configKey = JSON.stringify(rows);
	const hub = getGdtBindingHub(table);
	const [snapshot, setSnapshot] = useState<GdtTelemetrySnapshot>({
		configKey: "",
		values: {},
	});
	const values = snapshot.configKey === configKey ? snapshot.values : {};

	useEffect(() => {
		const configuredRows = JSON.parse(configKey) as TelemetryDisplayRow[];
		const unsubscribers = configuredRows.map((row) =>
			hub.subscribeBinding(row.binding, (state, result, receivedAtMs) => {
				let next: GdtTelemetryRowValue = { status: state.status };
				if (state.status === GDT_VALUE_STATUS.Ready) {
					if (result?.status === GDT_VALUE_STATUS.Ready)
						next = {
							status: GDT_VALUE_STATUS.Ready,
							value: result.field.value,
							kind: result.field.kind,
							receivedAtMs: receivedAtMs ?? Date.now(),
						};
					else
						next = {
							status: result?.status ?? GDT_VALUE_STATUS.Unavailable,
						};
				}
				setSnapshot((current) => {
					const base = current.configKey === configKey ? current.values : {};
					return { configKey, values: { ...base, [row.id]: next } };
				});
			}),
		);
		return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
	}, [configKey, hub]);

	return values;
}
