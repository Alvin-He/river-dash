import { GDT, REMOTE_TOPIC_CHANGED, type RemoteTopicSample } from "@river-dash/global-data-source";
import { messageString, parseBackendLog, parseStandStatus, type BackendLog, type StandStatus } from "./statusModel";

export const LOG_TOPIC = "nile_messages";
// Connection heartbeat; backend publisher is not implemented.
export const STATUS_TOPIC = "nile_stand_status";

export interface StatusSnapshot {
	readonly stand?: StandStatus;
	readonly receivedAt?: number;
	readonly latestLog?: BackendLog;
}

let snapshot: StatusSnapshot = {};
let logSample: RemoteTopicSample | undefined;
let statusSample: RemoteTopicSample | undefined;
const listeners = new Set<() => void>();

function refresh() {
	const log = GDT.get_remote_topic(LOG_TOPIC);
	const candidate = GDT.get_remote_topic(STATUS_TOPIC);
	// Accept only a read-only connection report.
	const status = candidate?.info.mode === "R" && candidate.info.type === "Message" ? candidate : undefined;
	let next = snapshot;
	if (log?.sample !== logSample) {
		logSample = log?.sample;
		const raw = messageString(logSample?.data);
		const parsed = raw === undefined ? undefined : parseBackendLog(raw);
		// Retain the last error/critical in arrival order; stand clocks can restart.
		if (parsed) next = { ...next, latestLog: parsed };
	}
	if (status?.sample !== statusSample) {
		statusSample = status?.sample;
		const raw = messageString(statusSample?.data);
		next = {
			...next,
			stand: raw === undefined ? undefined : parseStandStatus(raw),
			receivedAt: statusSample?.receivedAtMs,
		};
	}
	if (next !== snapshot) {
		snapshot = next;
		for (const listener of listeners) listener();
	}
}
// Retain logs and connection reports while the status bar is hidden.
GDT.addEventListener(REMOTE_TOPIC_CHANGED, refresh);
refresh();

export const statusSource = {
	getSnapshot: () => snapshot,
	subscribe(listener: () => void) {
		listeners.add(listener);
		return () => { listeners.delete(listener); };
	},
};
