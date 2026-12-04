import type { PendingCommand, PendingSnapshot } from "../../data/pendingCommandTracker";

export interface BackendLog {
	readonly severity: "ERROR" | "CRITICAL";
	readonly timestampMicros: string;
	readonly tag: string;
	readonly message: string;
	readonly raw: string;
}

/** Matches the exact MessageLogged format in backend/src/intake/nile_stand.rs.
 * Only the header determines severity; a marker inside message text is ignored.
 * The source timestamp is monotonic, not a wall-clock date.
 */
export function parseBackendLog(raw: string): BackendLog | undefined {
	const match = /^\s*(\d+)µs[ \t]+\[(ERR|CRT)\][ \t]+<([^>\r\n]+)>[ \t]+([\s\S]*?)\r?\n?$/.exec(raw);
	if (!match) return undefined;
	return {
		severity: match[2] === "CRT" ? "CRITICAL" : "ERROR",
		timestampMicros: match[1],
		tag: match[3],
		message: match[4],
		raw,
	};
}

/** The backend publishes 0 or 1 as a U32 update, not a heartbeat. */
export function parseConnectionReport(data: unknown): boolean | undefined {
	if (typeof data !== "object" || data === null) return undefined;
	const value = (data as { int?: unknown }).int;
	if (value === 0) return false;
	if (value === 1) return true;
	return undefined;
}

/** Both command and telemetry clients must report success for a connected stand. */
export function standConnection(
	stream: boolean | undefined,
	command: boolean | undefined,
): boolean | undefined {
	if (stream === false || command === false) return false;
	if (stream === true && command === true) return true;
	return undefined;
}

export function messageString(data: unknown): string | undefined {
	if (typeof data !== "object" || data === null) return undefined;
	const str = (data as { str?: unknown }).str;
	return typeof str === "string" ? str : undefined;
}

export function pendingSummary(
	simulated: readonly PendingCommand[],
	live: PendingSnapshot,
): string {
	const count = simulated.length + live.commands.length;
	if (count === 0) return live.available ? "None observed" : "None (simulation)";
	const labels = [
		...simulated.map((command) => `${command.label} (simulated)`),
		...live.commands.map((command) => `${command.label}${simulated.length ? " (live)" : ""}`),
	];
	const summary = `${count} · ${labels.join(", ")}`;
	return !live.available && live.commands.length > 0
		? `${summary} · Live updates unavailable`
		: summary;
}
