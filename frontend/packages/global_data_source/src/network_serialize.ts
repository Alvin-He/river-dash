import { err, type Result } from "neverthrow";
import type { Any, TypedData } from "./types/typed_data.ts";

export interface NetworkSerDeclare {
	/**
	 * Serialize the current object as a declaration.
	 */
	network_serialize_declare(): object;
}

export interface NetworkSerUpdate {
	/**
	 * Serialize this object's information for and update
	 */
	network_serialize_update(): object;
}

export interface NetworkDeUpdate {
	/**
	 * Deserialize the update and apply the update to this object.
	 * @param data the incoming data
	 */
	network_deserialize_update(data: object): Result<void, string>;
}

export interface NetworkDeDeclare<Self> {
	/**
	 * Receive a declaration and create `Self` based on the declaration.
	 *
	 * Reading any data fields before `Self` had an update or was written to is undefined behavior
	 *
	 * @param data the incoming data
	 */
	network_deserialize_declare(data: object): Result<Self, string>;
}

const declare_dispatch_mapping = new Map<string, NetworkDeDeclare<TypedData>>();

export function RegisterDeclareDeserializer(identifier: string) {
	return <Self extends NetworkDeDeclare<TypedData>>(
		target: Self,
		context: ClassDecoratorContext<never>,
	) => {
		context.addInitializer(function () {
			declare_dispatch_mapping.set(identifier, target);
		});
	};
}

/**
 * Automatically deserialize any data declare coming from network.
 * 	Ok if `type` is valid and data was successfully parsed.
 * 	Err if `type` is invalid or data was not successfully parsed.
 *
 * @param type the type string, matching {@link DataTypes_t}
 * @param data the incoming data
 * @returns the type if okay, error string if not
 */
// Update ./array_like.ts and tagged_union.ts when this function gets updated
export function network_deserialize_any_declare(
	type: string,
	data: object,
): Result<Any, string> {
	const deserializer = declare_dispatch_mapping.get(type);

	if (deserializer == undefined) return err("Unknown Data Type");
	return deserializer.network_deserialize_declare(data);
}
