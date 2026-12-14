import type { AccessRole_t } from "../../accessRole";

/** Authentication state used while resolving a console session. */
export const AUTH_STATUS = {
	Checking: "checking",
	Unavailable: "unavailable",
	Unauthenticated: "unauthenticated",
} as const;

export type AuthStatus_t =
	(typeof AUTH_STATUS)[keyof typeof AUTH_STATUS] | AccessRole_t;
