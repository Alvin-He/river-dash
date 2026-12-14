import {
	DASHBOARD_ORIGIN,
	type DashboardOrigin_t,
} from "../../contracts/dashboardProvider";

/** A neutral label: even a live-source adapter cannot prove sensor freshness. */
export function originLabel(origin: DashboardOrigin_t): string {
	switch (origin) {
		case DASHBOARD_ORIGIN.Demo:
			return "Demo";
		case DASHBOARD_ORIGIN.Live:
			return "Stream";
		case DASHBOARD_ORIGIN.Replay:
			return "Replay";
	}
}
