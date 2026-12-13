/** Supported P&ID presentation themes. */
export const PID_THEME = {
	Light: "light",
	Dark: "dark",
} as const;

export type PidTheme_t = (typeof PID_THEME)[keyof typeof PID_THEME];
