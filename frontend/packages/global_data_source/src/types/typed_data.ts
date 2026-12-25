import type { Result } from "neverthrow";
import type { AliasResolver } from "../topic/resolve.ts";
import { type DataTypes_t } from "../literals.ts";
import type {
	NetworkDeUpdate,
	NetworkSerDeclare,
	NetworkSerUpdate,
} from "../network_serialize.ts";
import { type NumberSized } from "./numerics.ts";
import type { Alias } from "../topic/alias.ts";

/**
 * The Super Interface of that all RiverDash types implement
 *
 */
export interface TypedData
	extends AliasResolver, NetworkDeUpdate, NetworkSerUpdate, NetworkSerDeclare {
	/** The type of this object */
	readonly TYPE: DataTypes_t;

	/**
	 * Sets a value by a numeric
	 *
	 * For numerics, this will be the value
	 * For enums and ADTs, this will be the active variant
	 * For Messages, Group and Records, this will not be available
	 *
	 * @returns Ok if success, error if some error msg
	 */
	set_numeric?(data: number | bigint): Result<void, string>;

	/**
	 * Sets a value by a string
	 *
	 * For Messages, this will be the value
	 * For enums and ADTs, this will be the active variant
	 * For numerics, Group and Records, this will not be available
	 *
	 * @returns Ok if success, error if some error msg
	 */
	set_string?(data: string): Result<void, string>;

	/** Converts a typed data into a numeric
	 *
	 *  For numerics, this will be the value
	 *  For enums, ADT this will be the active variant's discriminant
	 *  For Messages, Group and Records, this will not be available
	 *
	 *  @returns value or undefined if value unavailable
	 */
	into_numeric?(): Result<NumberSized<number | bigint> | undefined, string>;

	/** Converts a typed data into a string
	 *
	 *  For numerics and messages, this will be the values;
	 *  For enums and ADTs, this will be the active variant's name;
	 *  For Groups and Records, this will not be available
	 *
	 *  @returns value or undefined if value unavailable
	 */
	into_string?(): Result<string | undefined, string>;

	/**
	 * Enumerate all internal fields and variants into alias paths
	 * 
	 * This function will add all sub fields as alias paths into `all`. Which allows
	 * discovery of fields.
	 * 
	 * This does nothing on primitives. Only meaningful for compound data types
	 * 
	 * The return value of this function should be stable across a single declared type 
	 * 
	 * @param parent - the parent alias
	 * @param all - all the already existing aliases, new aliases will be added here;
	 */
	enumerate?(parent: Alias, all: Alias[]): void;
}

/**
 * Any compatible RiverDash datatype
 */
export type Any = TypedData;
