import {
	decodeRiverDashValue,
	type TelemetrySource,
} from "@de-nile/pid-viewer";
import { GDT, type GlobalDataTable } from "@river-dash/global-data-source";
import type { Transport } from "@river-dash/global-data-source/network_stream";
import { GDT_VALUE_STATUS } from "../../config/gdtEnums";
import { getGdtBindingHub } from "../../data/gdt/gdtBindingHub";

/** The diagram uses the same topic lifecycle as telemetry and graphs. */
export function createDiagramDataSource(
	table: GlobalDataTable<Transport>,
): TelemetrySource {
	const hub = getGdtBindingHub(table);
	return {
		/** Handles subscribe. */
		subscribe(name, listener) {
			return hub.subscribeTopic(name, (state) => {
				if (state.status !== "ready") {
					listener({
						status: GDT_VALUE_STATUS.Unavailable,
						message: "Topic has no current report",
					});
					return;
				}
				try {
					listener({
						status: "available",
						value: decodeRiverDashValue(state.data),
						updatedAt: state.timestamp.toString(),
						freshness: "unconfirmed",
					});
				} catch (error) {
					listener({
						status: "invalid",
						message: error instanceof Error ? error.message : String(error),
					});
				}
			});
		},
	};
}

export const diagramDataSource = createDiagramDataSource(GDT);
