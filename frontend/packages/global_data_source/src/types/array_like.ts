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
import { type TypedData, type Any } from "./typed_data.ts";
import {
	Alias,
	AliasLevel,
	IdentActiveValue,
	IdentType,
} from "../topic/alias.ts";
import type { Topic } from "../topic/topic.ts";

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
	implements TypedData, NetworkSerDeclare, NetworkSerUpdate, NetworkDeUpdate
{
	public static readonly TYPE: DataTypes_t = DataTypes.Group;
	public TYPE: DataTypes_t = Group.TYPE;

	private m_backing: ValueNamed<Any>[];
	private m_lookup: Map<string, ValueNamed<Any>>;

	/**
	 * Create a new Group
	 */
	public constructor() {
		this.m_backing = [];
		this.m_lookup = new Map();
	}

	/**
	 * Adds a new value to the group
	 *
	 * @param value the value
	 * @param name the name
	 * @returns `this` for method chaining
	 */
	public add_value(value: Any, name: string): Group {
		const val = this.m_lookup.get(name);
		if (val) {
			val.value = value;
			return this;
		} else {
			const new_val = new ValueNamed(name, value);
			this.m_backing.push(new_val);
			this.m_lookup.set(name, new_val);
		}

		return this;
	}

	/**
	 * Gets a value from the group
	 *
	 * @param name the name
	 * @returns value if it exists, undefined if not
	 */
	public get_value_name(name: string): ValueNamed<Any> | undefined {
		return this.m_lookup.get(name);
	}

	/**
	 * Gets a value from the group
	 *
	 * @param index the index
	 * @returns value if it exists, undefined if not
	 */
	public get_value_idx(index: number): ValueNamed<Any> | undefined {
		return this.m_backing[index];
	}

	/**
	 * Gets Iterator over all values
	 *
	 * @returns a readonly iterable array of {@link ValueNamed}
	 */
	public iter(): readonly ValueNamed<Any>[] {
		return this.m_backing;
	}

	/** Handles network serialize declare. */
	public network_serialize_declare(): object {
		const group_d: Group_d = [];

		for (const i of this.m_backing) {
			group_d.push({
				name: i.name,
				type: i.value.TYPE,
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
				).andTee((v) => new_group.add_value(v, i.name));

				if (r.isErr()) return r as Result<Group, string>;
			}

			return ok(new_group);
		});
	}

	/** Handles network serialize update. */
	public network_serialize_update(): object {
		const update_obj: Group_ut = [];

		for (const i of this.m_backing) {
			update_obj.push(i.value.network_serialize_update());
		}

		return update_obj;
	}

	/** Handles network deserialize update. */
	public network_deserialize_update(data: object): Result<void, string> {
		return zod_parse(Group_us, data).andThen((v) => {
			if (this.m_backing.length !== v.length)
				return err(
					`PARSE: Group Update Arr length mismatch: ${this.m_backing.length}, ${v.length}`,
				);

			for (let i = 0; i < v.length; i++) {
				const r = this.m_backing[i]?.value.network_deserialize_update(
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

	resolve(_t: Topic, level: AliasLevel): Result<Any, string> {
		let value;
		if (level.ident_type == IdentType.index) {
			if (level.ident == IdentActiveValue)
				return err("Active value not supported");
			value = this.m_backing[level.ident as number];
		} else {
			value = this.m_lookup.get(level.ident as string);
		}

		if (!value) return err("Not Found");
		if (level.type != undefined && level.type !== value.value.TYPE)
			return err("Type Mismatch");
		else return ok(value.value);
	}

	enumerate(parent: Alias, all: Alias[]): void {
		for (const i of this.m_backing) {
			const current = new Alias(
				...parent,
				new AliasLevel(IdentType.name, i.name, false, i.value.TYPE),
			);
			all.push(current);
			i.value.enumerate?.(current, all)
		}
	}
}
Group satisfies NetworkDeDeclare<Group>;

/**
 * A Value that exists in a {@link Group}
 */
export class ValueNamed<Data extends Any> {
	/** The name of this value */
	declare public readonly name: string;

	declare private m_value: Data;

	/** Create a new ValueNamed */
	public constructor(name: string, value: Data) {
		this.name = name;
		this.value = value;
	}

	/** The value */
	public set value(val: Data) {
		this.m_value = val;
	}
	public get value() {
		return this.m_value;
	}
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
