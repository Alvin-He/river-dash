export const LOG_TOPIC = "nile_messages";

const severityByMarker = {
	DBG: "DEBUG",
	INF: "INFO",
	WRN: "WARNING",
	ERR: "ERROR",
	CRT: "CRITICAL",
} as const;

export type NileLogSeverity = (typeof severityByMarker)[keyof typeof severityByMarker];

export interface NileLog {
	readonly severity: NileLogSeverity;
	readonly timestampMicros: string;
	readonly tag: string;
	readonly message: string;
	readonly raw: string;
}

/** The NILE log header contains a monotonic source timestamp, not wall-clock time. */
export function parseNileLog(raw: string): NileLog | undefined {
	const match = /^\s*(\d+)µs[ \t]+\[(DBG|INF|WRN|ERR|CRT)\][ \t]+<([^>\r\n]+)>[ \t]+([\s\S]*?)\r?\n?$/.exec(raw);
	if (!match) return undefined;
	return {
		severity: severityByMarker[match[2] as keyof typeof severityByMarker],
		timestampMicros: match[1],
		tag: match[3],
		message: match[4],
		raw,
	};
}

export function messageString(data: unknown): string | undefined {
	if (typeof data !== "object" || data === null) return undefined;
	const str = (data as { str?: unknown }).str;
	return typeof str === "string" ? str : undefined;
}

export type BackendLog = NileLog & { readonly severity: "ERROR" | "CRITICAL" };

/** Routine messages do not replace the status bar's latest error. */
export function parseBackendLog(raw: string): BackendLog | undefined {
	const log = parseNileLog(raw);
	if (log?.severity === "ERROR" || log?.severity === "CRITICAL") {
		return { ...log, severity: log.severity };
	}
	return undefined;
}
