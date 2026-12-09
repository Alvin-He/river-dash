import type { AccessRole } from "../auth/authApi";

export type DashboardProviderKind = "live" | "demo";

export type StandProviderSelection =
	| { readonly role: "viewer"; readonly kind: "live" }
	| { readonly role: "operator"; readonly kind: DashboardProviderKind };

/** Viewers always monitor live data; only operators choose a stand provider. */
export function resolveStartupProvider(
	role: AccessRole,
	requested: DashboardProviderKind | undefined,
): StandProviderSelection | undefined {
	if (role === "viewer") return { role, kind: "live" };
	return requested === undefined ? undefined : { role, kind: requested };
}

const PROVIDER_RELOAD_KEY = "riverdash:provider-after-reload";

/** Store a one-time provider choice before a full page reload. */
export function requestProviderAfterReload(
	kind: DashboardProviderKind,
	storage: Pick<Storage, "setItem"> = sessionStorage,
): void {
	storage.setItem(PROVIDER_RELOAD_KEY, kind);
}

/** Consume the provider choice once so startup cannot enter a reload loop. */
export function consumeProviderAfterReload(
	storage: Pick<Storage, "getItem" | "removeItem"> = sessionStorage,
): DashboardProviderKind | undefined {
	const value = storage.getItem(PROVIDER_RELOAD_KEY);
	storage.removeItem(PROVIDER_RELOAD_KEY);
	return value === "live" || value === "demo" ? value : undefined;
}
