import { EVENT_SEVERITY, type EventSeverity_t } from "../../config/eventEnums";
import { Message } from "@river-dash/global-data-source/types/types";

/** Uppercase severities expected by the backend log response. */
export const BACKEND_LOG_SEVERITY = {
	Error: "ERROR",
	Critical: "CRITICAL",
} as const;
type BackendLogSeverity_t =
	(typeof BACKEND_LOG_SEVERITY)[keyof typeof BACKEND_LOG_SEVERITY];

/** Severity represented by each NILE log prefix. */
const NILE_LOG_SEVERITY_BY_TAG = {
	DBG: EVENT_SEVERITY.Debug,
	INF: EVENT_SEVERITY.Info,
	WRN: EVENT_SEVERITY.Warning,
	ERR: EVENT_SEVERITY.Error,
	CRT: EVENT_SEVERITY.Critical,
} as const;

export interface NileLog {
	readonly severity: EventSeverity_t;
	readonly timestampMicros: string;
	readonly tag: string;
	readonly message: string;
	readonly raw: string;
}

export interface BackendLog extends Omit<NileLog, "severity"> {
	readonly severity: BackendLogSeverity_t;
}

/** The header alone establishes severity. The source timestamp is monotonic. */
export function parseNileLog(raw: string): NileLog | undefined {
	const match =
		/^\s*(\d+)µs[ \t]+\[([A-Z]+)\][ \t]+<([^>\r\n]+)>[ \t]+([\s\S]*?)\r?\n?$/.exec(
			raw,
		);
	if (!match) return undefined;
	return {
		severity:
			NILE_LOG_SEVERITY_BY_TAG[
				match[2] as keyof typeof NILE_LOG_SEVERITY_BY_TAG
			] ?? EVENT_SEVERITY.Unknown,
		timestampMicros: match[1],
		tag: match[3],
		message: match[4],
		raw,
	};
}

/** Parses backend log. */
export function parseBackendLog(raw: string): BackendLog | undefined {
	const parsed = parseNileLog(raw);
	if (
		parsed?.severity !== EVENT_SEVERITY.Error &&
		parsed?.severity !== EVENT_SEVERITY.Critical
	)
		return undefined;
	return {
		...parsed,
		severity:
			parsed.severity === EVENT_SEVERITY.Error
				? BACKEND_LOG_SEVERITY.Error
				: BACKEND_LOG_SEVERITY.Critical,
	};
}

/** Handles message string. */
export function messageString(data: unknown): string | undefined {
	if (data instanceof Message) return data.get();
	if (typeof data !== "object" || data === null) return undefined;
	const str = (data as { str?: unknown }).str;
	return typeof str === "string" ? str : undefined;
}
