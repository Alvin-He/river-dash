export interface TelemetryReading {
	name: string;
	value: string;
	age: string;
	/** True only for a declared numeric channel. */
	canGraph?: boolean;
}
