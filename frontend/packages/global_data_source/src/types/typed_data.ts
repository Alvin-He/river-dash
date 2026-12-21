import type { AliasResolver } from "../alias/resolve.ts";
import { type DataTypes_t } from "../literals.ts";
import type {
	NetworkDeUpdate,
	NetworkSerDeclare,
	NetworkSerUpdate,
} from "../network_serialize.ts";
import {
	type NumberSized
} from "./numerics.ts";

/**
 * The Super Interface of that all RiverDash types implement
 *
 */
export interface TypedData
	extends AliasResolver, NetworkDeUpdate, NetworkSerUpdate, NetworkSerDeclare {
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

/**
 * Any compatible RiverDash datatype
 */
export type Any = TypedData;
