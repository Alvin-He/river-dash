/** Connection phases shared by the tunnel manager and its browser status API. */
export const TUNNEL_PHASE = {
	Disabled: "disabled",
	Starting: "starting",
	Connected: "connected",
	Error: "error",
} as const;

export type TunnelPhase_t = (typeof TUNNEL_PHASE)[keyof typeof TUNNEL_PHASE];
