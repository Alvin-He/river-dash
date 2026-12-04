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

export interface StandStatus {
	readonly connected: boolean;
}

/** Decode the connection report independently of any other payload fields. */
export function parseStandStatus(raw: string): StandStatus | undefined {
	try {
		const report: unknown = JSON.parse(raw);
		if (!report || typeof report !== "object") return undefined;
		const { connected } = report as Record<string, unknown>;
		return typeof connected === "boolean" ? { connected } : undefined;
	} catch {
		return undefined;
	}
}

/** Maximum age of a connection report measured from browser receipt. */
export const STATUS_LEASE_MS = 5000;

export function currentStatus(
	status: StandStatus | undefined,
	receivedAt: number | undefined,
	now: number,
): StandStatus | undefined {
	if (!status || receivedAt === undefined || !Number.isFinite(receivedAt)) {
		return undefined;
	}
	const age = now - receivedAt;
	return age >= 0 && age < STATUS_LEASE_MS ? status : undefined;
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
