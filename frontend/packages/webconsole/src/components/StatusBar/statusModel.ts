import type { PendingSnapshot } from "../../data/commands/pendingCommandTracker";
import type { DashboardProviderKind_t } from "../../data/providers/providerReload";
import { DASHBOARD_PROVIDER_KIND } from "../../data/providers/providerReload";
export { parseConnectionReport } from "../../data/connections/standConnectionTopics";

/** Both command and telemetry clients must report success for a connected stand. */
export function standConnection(
	stream: boolean | undefined,
	command: boolean | undefined,
): boolean | undefined {
	if (stream === false || command === false) return false;
	if (stream === true && command === true) return true;
	return undefined;
}

/** Handles pending summary. */
export function pendingSummary(
	pending: PendingSnapshot,
	provider: DashboardProviderKind_t,
): string {
	const origin =
		provider === DASHBOARD_PROVIDER_KIND.Demo ? "Simulation" : "Live";
	if (pending.commands.length === 0)
		return pending.available
			? "None observed"
			: `Unavailable (${origin.toLowerCase()})`;
	const summary = `${pending.commands.length} · ${pending.commands.map((command) => command.label).join(", ")}`;
	return !pending.available
		? `${summary} · ${origin} updates unavailable`
		: summary;
}
