/** Provider modes selected before the dashboard opens. */
export const DASHBOARD_PROVIDER_KIND = {
	Live: "live",
	Demo: "demo",
} as const;

export type DashboardProviderKind_t =
	(typeof DASHBOARD_PROVIDER_KIND)[keyof typeof DASHBOARD_PROVIDER_KIND];

/** Origins shown by data-bound dashboard modules. */
export const DASHBOARD_ORIGIN = {
	Live: "live",
	Demo: "demo",
	/** Reserved origin; replay behavior is not implemented. */
	Replay: "replay",
} as const;

export type DashboardOrigin_t =
	(typeof DASHBOARD_ORIGIN)[keyof typeof DASHBOARD_ORIGIN];
