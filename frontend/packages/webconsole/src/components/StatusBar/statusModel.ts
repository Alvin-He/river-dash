import type { PendingSnapshot } from "../../data/pendingCommandTracker";
export { parseConnectionReport } from "../../data/standConnectionTopics";

/** Both command and telemetry clients must report success for a connected stand. */
export function standConnection(
	stream: boolean | undefined,
	command: boolean | undefined,
): boolean | undefined {
	if (stream === false || command === false) return false;
	if (stream === true && command === true) return true;
	return undefined;
}

export function pendingSummary(
	pending: PendingSnapshot,
	provider: "live" | "demo",
): string {
	const origin = provider === "demo" ? "Simulation" : "Live";
	if (pending.commands.length === 0) return pending.available ? "None observed" : `Unavailable (${origin.toLowerCase()})`;
	const summary = `${pending.commands.length} · ${pending.commands.map((command) => command.label).join(", ")}`;
	return !pending.available
		? `${summary} · ${origin} updates unavailable`
		: summary;
}
