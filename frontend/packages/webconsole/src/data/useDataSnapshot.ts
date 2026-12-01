import { useCallback, useSyncExternalStore } from "react";
import type { DashboardDataSource } from "./types";

/** Keep React in sync without retaining a previous provider's snapshot. */
export function useDataSnapshot(source: DashboardDataSource) {
	const subscribe = useCallback(
		(listener: () => void) => source.subscribe(listener),
		[source],
	);
	const getSnapshot = useCallback(() => source.getSnapshot(), [source]);
	return useSyncExternalStore(subscribe, getSnapshot);
}
