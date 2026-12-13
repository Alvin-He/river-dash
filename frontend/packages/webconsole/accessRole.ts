/** Roles assigned by the frontend gateway and enforced by the console. */
export const ACCESS_ROLE = {
	Operator: "operator",
	Viewer: "viewer",
} as const;

export type AccessRole_t = (typeof ACCESS_ROLE)[keyof typeof ACCESS_ROLE];
