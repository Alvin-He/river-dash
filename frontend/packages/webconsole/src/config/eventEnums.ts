/** Event kinds retained in the session-local operator history. */
export const EVENT_KIND = {
	Request: "REQUEST",
	Response: "RESPONSE",
	Report: "REPORT",
	System: "SYSTEM",
	Log: "LOG",
} as const;
export type EventKind_t = (typeof EVENT_KIND)[keyof typeof EVENT_KIND];

/** Severity labels shared by parsed NILE messages and operator history. */
export const EVENT_SEVERITY = {
	Debug: "debug",
	Info: "info",
	Warning: "warning",
	Error: "error",
	Critical: "critical",
	Unknown: "unknown",
} as const;
export type EventSeverity_t =
	(typeof EVENT_SEVERITY)[keyof typeof EVENT_SEVERITY];
