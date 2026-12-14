import { ACCESS_ROLE, type AccessRole_t } from "../../auth/accessRole";
import {
	DASHBOARD_PROVIDER_KIND,
	type DashboardProviderKind_t,
} from "../../contracts/dashboardProvider";

export { DASHBOARD_PROVIDER_KIND } from "../../contracts/dashboardProvider";
export type { DashboardProviderKind_t } from "../../contracts/dashboardProvider";

export type StandProviderSelection =
	| {
			readonly role: typeof ACCESS_ROLE.Viewer;
			readonly kind: typeof DASHBOARD_PROVIDER_KIND.Live;
	  }
	| {
			readonly role: typeof ACCESS_ROLE.Operator;
			readonly kind: DashboardProviderKind_t;
	  };

/** Viewers always monitor live data; only operators choose a stand provider. */
export function resolveStartupProvider(
	role: AccessRole_t,
	requested: DashboardProviderKind_t | undefined,
): StandProviderSelection | undefined {
	if (role === ACCESS_ROLE.Viewer)
		return { role, kind: DASHBOARD_PROVIDER_KIND.Live };
	return requested === undefined ? undefined : { role, kind: requested };
}

const PROVIDER_RELOAD_KEY = "riverdash:provider-after-reload";

/** Store a one-time provider choice before a full page reload. */
export function requestProviderAfterReload(
	kind: DashboardProviderKind_t,
	storage: Pick<Storage, "setItem"> = sessionStorage,
): void {
	storage.setItem(PROVIDER_RELOAD_KEY, kind);
}

/** Consume the provider choice once so startup cannot enter a reload loop. */
export function consumeProviderAfterReload(
	storage: Pick<Storage, "getItem" | "removeItem"> = sessionStorage,
): DashboardProviderKind_t | undefined {
	const value = storage.getItem(PROVIDER_RELOAD_KEY);
	storage.removeItem(PROVIDER_RELOAD_KEY);
	return Object.values(DASHBOARD_PROVIDER_KIND).find((kind) => kind === value);
}
