import type { DataTypes_t } from "../literals.ts";
import type { NumberSized } from "./numerics.ts";

export abstract class TypedData {
	/** The type of this object */
	public readonly TYPE: DataTypes_t;

	/** Creates a TypedData */
	protected constructor(type: DataTypes_t) {
		this.TYPE = type;
	}

	/** Converts a typed data into a numeric, this is available for all numeric types */
	public abstract into_numeric(): NumberSized<number | bigint> | undefined;

	/** Converts a typed data into a string
	 *
	 *  For numerics and messages, this will be the values;
	 *  For enums and ADTs, this will be the active variant name;
	 *  For Groups and Records, this will be the field name
	 */
	public abstract into_string(): string | undefined;
}
