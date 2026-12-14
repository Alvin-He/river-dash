/** Operating-mode values carried by NILE GDT declarations and reports. */
export const OPERATING_MODE = {
	Safe: "SAFE",
	Checkout: "CHECKOUT",
	OxFill: "OX_FILL",
	PressurizationFire: "PRESSURIZATION_FIRE",
} as const;

export type OperatingMode_t =
	(typeof OPERATING_MODE)[keyof typeof OPERATING_MODE];

/** Enum labels carried by GDT valve report values. */
export const VALVE_REPORT_NAME = {
	Open: "Open",
	Closed: "Closed",
	Unknown: "Unknown",
} as const;

export type ValveReportName_t =
	(typeof VALVE_REPORT_NAME)[keyof typeof VALVE_REPORT_NAME];
