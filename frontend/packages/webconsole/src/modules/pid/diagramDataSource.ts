import {
	decodeRiverDashValue,
	type TelemetrySource,
} from "@de-nile/pid-viewer";
import type { GlobalDataTable } from "@river-dash/global-data-source";
import type { Transport } from "@river-dash/global-data-source/network_stream";
import { GDT_VALUE_STATUS } from "../../config/gdtEnums";
import { EventTopicUpdate } from "@river-dash/global-data-source/topic/topic";

/** The diagram uses the same topic lifecycle as telemetry and graphs. */
export function createDiagramDataSource(
	table: GlobalDataTable<Transport>,
): TelemetrySource {
	return {
		/** Handles subscribe. */
		subscribe(name, listener) {
			const result = table.get_topic(name);
			if (result.isErr()) {
				listener({
					status: GDT_VALUE_STATUS.Unavailable,
					message: "Topic is not available",
				});
				return () => {};
			}
			const topic = result.value;
			const update = () => {
				const timestamp = topic.get_last_update_time();
				if (!timestamp) {
					listener({
						status: GDT_VALUE_STATUS.Unavailable,
						message: "Topic has no current report",
					});
					return;
				}
				try {
					listener({
						status: "available",
						value: decodeRiverDashValue(topic.get_data_reference()),
						updatedAt: timestamp.toString(),
						freshness: "unconfirmed",
					});
				} catch (error) {
					listener({
						status: "invalid",
						message: error instanceof Error ? error.message : String(error),
					});
				}
			};
			topic.addEventListener(EventTopicUpdate.TYPE, update);
			update();
			return () => topic.removeEventListener(EventTopicUpdate.TYPE, update);
		},
	};
}
