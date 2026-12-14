/** Browser storage keys and input limits for persisted dashboard layouts. */
export const ACTIVE_LAYOUT_STORAGE_KEY = "river-dash-layout-v1";
export const LAYOUT_CONFIGURATIONS_KEY = "river-dash-layout-configurations-v1";
export const STATUS_BAR_POSITION_STORAGE_KEY =
	"river-dash-status-bar-position-v1";
export const LAYOUT_CONFIGURATION_FORMAT = "river-dash-layout";
/** Dock positions supported by the status bar. */
export const STATUS_BAR_POSITION = {
	Top: "top",
	Bottom: "bottom",
} as const;
export type StatusBarPosition_t =
	(typeof STATUS_BAR_POSITION)[keyof typeof STATUS_BAR_POSITION];

export const MAX_LAYOUT_CONFIGURATIONS = 30;
export const MAX_LAYOUT_IMPORT_BYTES = 128 * 1024;
export const MAX_LAYOUT_NAME_LENGTH = 48;
export const MAX_LAYOUT_REFERENCE_WIDTH = 100_000;
export const MAX_LAYOUT_COORDINATE = 250_000;

/** Display label matching the import byte limit. */
export const LAYOUT_IMPORT_SIZE_LABEL = "128 KB";
