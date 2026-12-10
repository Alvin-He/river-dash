export interface TelemetryReading {
	name: string;
	value: string;
	age: string;
	/** Local receipt time, not a synchronized sensor timestamp. */
	receivedAtMs?: number;
	/** True only for a declared numeric channel. */
	canGraph?: boolean;
}
