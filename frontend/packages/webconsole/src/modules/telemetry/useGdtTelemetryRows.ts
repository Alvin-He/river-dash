import { useEffect, useState } from "react";
import { GDT, type GlobalDataTable } from "@river-dash/global-data-source";
import type { Transport } from "@river-dash/global-data-source/network_stream";
import { Enum, Message, NumberBigInteger, NumberDecimal, NumberNorInteger } from "@river-dash/global-data-source/types/types";
import { resolveBoundTopic, subscribeTopic } from "../../data/gdt/topicSubscription";
import type { TelemetryDisplayRow } from "./telemetrySettings";
import { GDT_VALUE_STATUS } from "../../config/gdtEnums";

export interface GdtTelemetryRowValue {
	readonly status: string;
	readonly value?: number | string;
	readonly receivedAtMs?: number;
}

function scalar(value: unknown): number | string | undefined {
	if (value instanceof NumberDecimal || value instanceof NumberNorInteger) {
		const number = value.get();
		return Number.isFinite(number) ? number : undefined;
	}
	if (value instanceof NumberBigInteger) {
		const big = value.get();
		const number = Number(big);
		return Number.isSafeInteger(number) ? number : big.toString();
	}
	if (value instanceof Message) return value.get();
	if (value instanceof Enum) return value.get_active()?.name;
	return undefined;
}

/** Subscribe directly to each configured topic and display scalar topic values. */
export function useGdtTelemetryRows(
	rows: readonly TelemetryDisplayRow[],
	table: GlobalDataTable<Transport> = GDT,
) {
	const configKey = JSON.stringify(rows.map(({ id, binding }) => ({ id, topic_alias: binding.topic_alias, unit: binding.unit })));
	const [values, setValues] = useState<Readonly<Record<string, GdtTelemetryRowValue>>>({});
	useEffect(() => {
		const configuredRows = JSON.parse(configKey) as Array<{id: string; topic_alias: string; unit: string}>;
		const unsubscribers = configuredRows.flatMap((row) => {
			const topic = resolveBoundTopic(table, { ...row, topic: undefined });
			if (!topic) {
				setValues((current) => ({ ...current, [row.id]: { status: GDT_VALUE_STATUS.Unavailable } }));
				return [];
			}
			const update = () => {
				const timestamp = topic.get_last_update_time();
				const value = timestamp ? scalar(topic.get_data_reference()) : undefined;
				setValues((current) => ({
					...current,
					[row.id]: value === undefined
						? { status: GDT_VALUE_STATUS.Unavailable }
						: { status: GDT_VALUE_STATUS.Ready, value, receivedAtMs: Date.now() },
				}));
			};
			const unsubscribe = subscribeTopic(topic, update);
			update();
			return [unsubscribe];
		});
		return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
	}, [configKey, table]);
	return values;
}
