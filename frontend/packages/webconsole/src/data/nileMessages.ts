export interface NileLog {
	readonly severity: "debug" | "info" | "warning" | "error" | "critical" | "unknown";
	readonly timestampMicros: string;
	readonly tag: string;
	readonly message: string;
	readonly raw: string;
}

export interface BackendLog extends Omit<NileLog, "severity"> {
	readonly severity: "ERROR" | "CRITICAL";
}

/** The header alone establishes severity. The source timestamp is monotonic. */
export function parseNileLog(raw: string): NileLog | undefined {
	const match = /^\s*(\d+)µs[ \t]+\[([A-Z]+)\][ \t]+<([^>\r\n]+)>[ \t]+([\s\S]*?)\r?\n?$/.exec(raw);
	if (!match) return undefined;
	const severities: Readonly<Record<string, NileLog["severity"]>> = {
		DBG: "debug", INF: "info", WRN: "warning", ERR: "error", CRT: "critical",
	};
	return { severity: severities[match[2]] ?? "unknown", timestampMicros: match[1], tag: match[3], message: match[4], raw };
}

export function parseBackendLog(raw: string): BackendLog | undefined {
	const parsed = parseNileLog(raw);
	if (parsed?.severity !== "error" && parsed?.severity !== "critical") return undefined;
	return { ...parsed, severity: parsed.severity === "error" ? "ERROR" : "CRITICAL" };
}

export function messageString(data: unknown): string | undefined {
	if (typeof data !== "object" || data === null) return undefined;
	const str = (data as { str?: unknown }).str;
	return typeof str === "string" ? str : undefined;
}
