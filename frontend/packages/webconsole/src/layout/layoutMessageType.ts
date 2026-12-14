/** Result states shown after layout operations. */
export const LAYOUT_MESSAGE_TYPE = {
	Success: "success",
	Error: "error",
} as const;

export type LayoutMessageType_t =
	(typeof LAYOUT_MESSAGE_TYPE)[keyof typeof LAYOUT_MESSAGE_TYPE];
