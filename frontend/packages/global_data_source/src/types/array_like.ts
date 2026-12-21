import { err, type Result, ok } from "neverthrow";
import { type DataTypes_t, DataTypes } from "../literals.js";
import {
	type Group_d,
	zod_parse,
	Group_ds,
	type Group_ut,
	Group_us,
} from "../network_schema.ts";
import {
	type NetworkSerDeclare,
	type NetworkSerUpdate,
	type NetworkDeUpdate,
	type NetworkDeDeclare,
	network_deserialize_any_declare,
	RegisterDeclareDeserializer,
} from "../network_serialize.ts";
import { NumberSized } from "./numerics.ts";
import {
	type TypedData,
	type Any,
} from "./typed_data.ts";
import { IdentType, type AliasLevel } from "../alias/alias.ts";

/**
 * A group of data types. This is a list of data types that is grouped together.
 * 	Similar to an array.
 *
 * All items of a group are {@link ValueNamed}.
 *
 * Usage:
 * ```js
 * new Group()
 *		.add_value(F32.from(0.0), "Sensor 1", F32.TYPE)
 *		.add_value(F32.from(0.1), "Sensor 2", F32.TYPE)
 *		.add_value(F32.from(0.2), "Sensor 3", F32.TYPE)
 * ;
 * ```
 */
@RegisterDeclareDeserializer(DataTypes.Group)
export class Group
	extends Array<ValueNamed<Any>>
	implements TypedData, NetworkSerDeclare, NetworkSerUpdate, NetworkDeUpdate
{
	public static readonly TYPE: DataTypes_t = DataTypes.Group;
	public TYPE: DataTypes_t = Group.TYPE;

	/**
	 * Create a new Group
	 */
	public constructor() {
		super();
	}

	/**
	 * Adds a new value to the group
	 *
	 * @param value the value
	 * @param name the name
	 * @param type the type of value
	 * @returns `this` for method chaining
	 */
	public add_value(value: Any, name: string, type: DataTypes_t): Group {
		this.push({ value, name, type });
		return this;
	}

	/** Handles network serialize declare. */
	public network_serialize_declare(): object {
		const group_d: Group_d = [];

		for (const i of this) {
			group_d.push({
				name: i.name,
				type: i.type,
				value: i.value.network_serialize_declare(),
			});
		}

		return group_d;
	}

	/** Handles network deserialize declare. */
	public static network_deserialize_declare(
		data: object,
	): Result<Group, string> {
		return zod_parse(Group_ds, data).andThen((v) => {
			const new_group = new Group();

			for (const i of v) {
				const r = network_deserialize_any_declare(
					i.type,
					i.value as object,
				).andTee((v) => new_group.add_value(v, i.name, i.type));

				if (r.isErr()) return r as Result<Group, string>;
			}

			return ok(new_group);
		});
	}

	/** Handles network serialize update. */
	public network_serialize_update(): object {
		const update_obj: Group_ut = [];

		for (const i of this) {
			update_obj.push(i.value.network_serialize_update());
		}

		return update_obj;
	}

	/** Handles network deserialize update. */
	public network_deserialize_update(data: object): Result<void, string> {
		return zod_parse(Group_us, data).andThen((v) => {
			if (this.length !== v.length)
				return err(
					`PARSE: Group Update Arr length mismatch: ${this.length}, ${v.length}`,
				);

			for (let i = 0; i < this.length; i++) {
				const r = this[i]?.value.network_deserialize_update(
					(v[i] as object) ?? new Object(), // new object should be unreachable
				);

				if (r === undefined)
					return err(
						"Unreachable has been reached -- types.ts/network_deserialize_update",
					);
				if (r.isErr()) return err(r.error);
			}

			return ok();
		});
	}

	into_numeric(): NumberSized<number | bigint> | undefined {
		return undefined;
	}
	into_string(): string | undefined {
		return undefined;
	}

	resolve(level: AliasLevel): Result<Any, string> {
		let value = undefined;
		if (level.ident_type == IdentType.index)
			value = this[level.ident as number];
		else {
			const name = level.ident as string;
			for (const i of this) {
				if (i.name === name) {
					value = i;
					break;
				}
			}
		}

		if (!value) return err("Not Found");
		else return ok(value.value);
	}
}
Group satisfies NetworkDeDeclare<Group>;

/**
 * A Value that exists in a {@link Group}
 */
export interface ValueNamed<Data extends Any> {
	/** The value */
	value: Data;
	/** The name of this value */
	name: string;
	/** the type of this value */
	type: DataTypes_t;
}

/**
 * A record is a group with a special sense of self
 *
 * Usage:
 * ```js
 * new Record()
 *		.add_value(F32.from(10.3), "X", F32.TYPE)
 *		.add_value(F32.from(23.1), "Y", F32.TYPE)
 *		.add_value(F32.from(99.2), "Z", F32.TYPE)
 * ;
 * ```
 */
@RegisterDeclareDeserializer(DataTypes.Record)
export class Record extends Group {
	public static override readonly TYPE: DataTypes_t = DataTypes.Record;
}
