import { err, type Result } from "neverthrow";
import { type DataTypes_t, DataTypes } from "../literals.ts";
import { F32, F64, I16, I64, U16, U32, U64, I32 } from "./numerics.ts";
import { Message } from "./message.js";
import { ADT, Enum } from "./tagged_unions.js";
import { Group, Record } from "./array_like.ts";

/**
 * Any compatible RiverDash datatype
 */
export type Any =
	| I16
	| I32
	| I64
	| U16
	| U32
	| U64
	| F32
	| F64
	| Message
	| Enum
	| Group
	| Record
	| ADT;

// Re export literals
export { type DataTypes_t, DataTypes } from "../literals.ts";

// Re export types
export {
	F32,
	F64,
	I16,
	I64,
	U16,
	U32,
	U64,
	I32,
	NumberSized,
} from "./numerics.ts";
export { Message } from "./message.js";
export { ADT, Enum } from "./tagged_unions.js";
export { Group, Record } from "./array_like.ts";

/**
 * Automatically deserialize any data declare coming from network.
 * 	Ok if `type` is valid and data was successfully parsed.
 * 	Err if `type` is invalid or data was not successfully parsed.
 *
 * @param type the type string, matching {@link DataTypes_t}
 * @param data the incoming data
 * @returns the type if okay, error string if not
 */
export function network_deserialize_any_declare(
	type: string,
	data: object,
): Result<Any, string> {
	switch (type as DataTypes_t) {
		case DataTypes.F32:
			return F32.network_deserialize_declare(data);
		case DataTypes.F64:
			return F64.network_deserialize_declare(data);
		case DataTypes.I16:
			return I16.network_deserialize_declare(data);
		case DataTypes.I32:
			return I32.network_deserialize_declare(data);
		case DataTypes.I64:
			return I64.network_deserialize_declare(data);
		case DataTypes.U16:
			return U16.network_deserialize_declare(data);
		case DataTypes.U32:
			return U32.network_deserialize_declare(data);
		case DataTypes.U64:
			return U64.network_deserialize_declare(data);
		case DataTypes.Message:
			return Message.network_deserialize_declare(data);
		case DataTypes.Enum:
			return Enum.network_deserialize_declare(data);
		case DataTypes.ADT:
			return ADT.network_deserialize_declare(data);
		case DataTypes.Group:
			return Group.network_deserialize_declare(data);
		case DataTypes.Record:
			return Record.network_deserialize_declare(data);
		default:
			return err(`PARSE: Unknown type: ${type}\n`);
	}
}
