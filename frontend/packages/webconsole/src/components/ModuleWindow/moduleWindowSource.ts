/** Source labels for detached module windows. */
export const MODULE_WINDOW_SOURCE = {
	Live: "live",
	Simulation: "simulation",
} as const;

export type ModuleWindowSource_t =
	(typeof MODULE_WINDOW_SOURCE)[keyof typeof MODULE_WINDOW_SOURCE];
