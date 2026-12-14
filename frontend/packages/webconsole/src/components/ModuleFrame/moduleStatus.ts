/** Semantic states used by shared module frames. */
export const MODULE_STATUS = {
	Live: "live",
	Idle: "idle",
	Warning: "warning",
	Error: "error",
} as const;

export type ModuleStatus_t = (typeof MODULE_STATUS)[keyof typeof MODULE_STATUS];
