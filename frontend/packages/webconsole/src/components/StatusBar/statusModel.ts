import type { PendingSnapshot } from "../../data/pendingCommandTracker";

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
	kind: "simulation" | "live",
): string {
	if (pending.commands.length === 0) {
		if (kind === "simulation") return "None";
		return pending.available ? "None observed" : "Unavailable";
	}
	const labels = pending.commands.map((command) => command.label);
	const summary = `${labels.length} · ${labels.join(", ")}`;
	return kind === "live" && !pending.available
		? `${summary} · Live updates unavailable`
		: summary;
}
