import type { DataTypes_t } from "../literals.ts";
import type { NumberSized } from "./numerics.ts";

/**
 * The Super Interface of that all RiverDash types implement
 * 
 */
export interface TypedData {
	/** The type of this object */
	readonly TYPE: DataTypes_t;

	/** Converts a typed data into a numeric, this is available for all numeric types */
	into_numeric(): NumberSized<number | bigint> | undefined;

	/** Converts a typed data into a string
	 *
	 *  For numerics and messages, this will be the values;
	 *  For enums and ADTs, this will be the active variant name;
	 *  For Groups and Records, this will not be available
	 */
	into_string(): string | undefined;
}
