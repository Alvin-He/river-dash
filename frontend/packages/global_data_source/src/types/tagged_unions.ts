import { err, ok, type Result } from "neverthrow";
import { type DataTypes_t, DataTypes } from "../literals.js";
import {
	type TaggedUnion_ut,
	zod_parse,
	TaggedUnion_us,
	type Enum_dt,
	Enum_ds,
	type ADT_dt,
	ADT_ds,
	type ADT_ut,
	ADT_us,
} from "../network_schema.ts";
import {
	type NetworkSerUpdate,
	type NetworkDeUpdate,
	type NetworkSerDeclare,
	type NetworkDeDeclare,
	network_deserialize_any_declare,
	RegisterDeclareDeserializer,
} from "../network_serialize.ts";
import { Message } from "./message.ts";
import { F64, NumberSized } from "./numerics.ts";
import { type TypedData, type Any } from "./typed_data.ts";
import {
	Alias,
	AliasLevel,
	IdentActiveValue,
	IdentType,
} from "../topic/alias.ts";
import type { Topic } from "../topic/topic.ts";

/**
 * An TaggedUnion. (aka ADT)
 */
export abstract class TaggedUnion<T>
	implements TypedData, NetworkSerUpdate, NetworkDeUpdate, NetworkSerDeclare
{
	protected m_variants: Map<number, TUVariant<T>>;
	protected m_lookup: Map<string, TUVariant<T>>;
	protected m_active: TUVariant<T> | undefined;
	public abstract TYPE: DataTypes_t;

	public abstract resolve(topic: Topic, level: AliasLevel): Result<Any, string>;
	public abstract network_serialize_declare(): object;
	public abstract enumerate(parent: Alias, all: Alias[]): void;

	/**
	 * Create a new tagged union
	 */
	public constructor() {
		this.m_variants = new Map();
		this.m_lookup = new Map();
		this.m_active = undefined;
	}

	/**
	 * Associate a discriminant to a value
	 *
	 * @param discriminant discriminant of value
	 * @param name the name of this value
	 * @param value value to associate to
	 * @returns `this` TaggedUnion for method chaining
	 */
	public associate(
		discriminant: number,
		name: string,
		value: T,
	): TaggedUnion<T> {
		const variant_name = this.m_lookup.get(name);
		const variant_disc = this.m_variants.get(discriminant);
		if (variant_name != undefined || variant_disc != undefined) {
			if (variant_name == variant_disc) {
				variant_name!.value = value;
				return this;
			}

			console.warn(`ADT mismatched variants for ${name} : ${discriminant}`);

			if (variant_name) {
				this.m_lookup.delete(variant_name.name);
				this.m_variants.delete(variant_name.discriminant);

				console.warn(
					`Old ADT variant ${variant_name.name} : ${variant_name.discriminant} removed`,
				);
			}
			if (variant_disc) {
				this.m_lookup.delete(variant_disc.name);
				this.m_variants.delete(variant_disc.discriminant);

				console.warn(
					`Old ADT variant ${variant_disc.name} : ${variant_disc.discriminant} removed`,
				);
			}
		}

		const variant = new TUVariant(this, discriminant, name, value);
		this.m_variants.set(discriminant, variant);
		this.m_lookup.set(name, variant);

		return this;
	}

	/**
	 * Sets the current active variant
	 *
	 * @param discriminant the active discriminant
	 * @returns Ok(void) if nothing, Err if discriminant do not exist
	 */
	public set_active(discriminant: number): Result<null, string>;
	/**
	 * Sets the current active variant
	 *
	 * @param variant the active variant
	 * @returns Ok(void) if nothing, Err if variant do not exist
	 */
	public set_active(variant: string | TUVariant<T>): Result<null, string>;
	public set_active(
		ident: number | string | TUVariant<T>,
	): Result<null, string>;
	/** Set active. */
	public set_active(
		ident: number | string | TUVariant<T>,
	): Result<null, string> {
		let variant: TUVariant<T>;
		if (typeof ident === "number") {
			const r = this.get_variant(ident);
			if (r == undefined) return err("ASSERT: Bad Variant!\n");
			variant = r;
		} else if (typeof ident === "string") {
			const r = this.m_lookup.get(ident);
			if (r == undefined) return err("ASSERT: Bad Variant!\n");
			variant = r;
		} else {
			if (ident.parent !== this) return err("ASSERT: Bad Variant!\n");
			variant = ident;
		}

		this.m_active = variant;
		return ok(null);
	}

	/**
	 * gets the current active variant
	 *
	 * @returns the active variant
	 */
	public get_active(): TUVariant<T> | undefined {
		return this.m_active;
	}

	/** Enumerate declared variants without selecting an active value. */
	public get_variants(): readonly TUVariant<T>[] {
		return Array.from(this.m_variants.values());
	}

	/**
	 * Find a variant associated with a discriminant
	 *
	 * @param discriminant the discriminant to look up
	 * @returns the variant or undefined if not found
	 */
	public get_variant(discriminant: number): TUVariant<T> | undefined {
		return this.m_variants.get(discriminant);
	}

	/** Handles network serialize update. */
	public network_serialize_update(): object {
		if (this.m_active == undefined) return {} satisfies TaggedUnion_ut;

		return { variant: this.m_active.discriminant } satisfies TaggedUnion_ut;
	}
	/** Handles network deserialize update. */
	public network_deserialize_update(data: object): Result<void, string> {
		return zod_parse(TaggedUnion_us, data).andThen((v) => {
			if (v.variant !== undefined) {
				return this.set_active(v.variant) as Result<unknown, string> as Result<
					void,
					string
				>;
			} else {
				this.m_active = undefined;
				return ok();
			}
		});
	}

	public into_numeric(): Result<NumberSized<number | bigint>, string> {
		if (this.m_active == undefined) return err("No active variant");
		else
			return F64.from(this.m_active.discriminant).match(
				(v) => ok(v),
				// this should never happen since disc are just a full F64
				(_) => err("Discriminant can not fit into a `number`"),
			);
	}

	public into_string(): Result<string, string> {
		if (this.m_active == undefined) return err("No active variant");
		else return ok(this.m_active.name);
	}

	public set_numeric(data: number | bigint): Result<void, string> {
		return this.set_active(Number(data)) as Result<unknown, string> as Result<
			void,
			string
		>;
	}
	public set_string(data: string): Result<void, string> {
		return this.set_active(data) as Result<unknown, string> as Result<
			void,
			string
		>;
	}
}

/**
 * A TaggedUnion Variant
 */
export class TUVariant<T> {
	/** The TaggedUnion this Variant is under */
	public readonly parent: TaggedUnion<T>;
	/** This variant's discriminant */
	public readonly discriminant: number;
	/** This variant's name */
	public readonly name: string;

	declare private m_value: T;
	/** The value of this variant */
	public set value(val: T) {
		this.m_value = val;
	}
	public get value(): T {
		return this.m_value;
	}

	public constructor(
		parent: TaggedUnion<T>,
		disc: number,
		name: string,
		value: T,
	) {
		this.parent = parent;
		this.discriminant = disc;
		this.name = name;
		this.value = value;
	}
}

/**
 * An Enum. This is a {@link TaggedUnion} of nothing (void, void).
 * It associates a discriminant with an name.
 *
 * Usage:
 * ```js
 *	let enum = new Enum()
 *		.associate(0, "hello world")
 *		.associate(1, "variant 1")
 *	;
 *  enum.set_active(1);
 * ```
 */
@RegisterDeclareDeserializer(DataTypes.Enum)
export class Enum extends TaggedUnion<void> implements NetworkSerDeclare {
	public static readonly TYPE: DataTypes_t = DataTypes.Enum;
	public readonly TYPE: DataTypes_t = Enum.TYPE;
	/** Handles network serialize declare. */
	public network_serialize_declare(): object {
		const enum_dec: Enum_dt = { variants: [] };

		for (const v of this.m_variants.values()) {
			enum_dec.variants.push([v.discriminant, v.name]);
		}

		return enum_dec;
	}

	/** Handles network deserialize declare. */
	public static network_deserialize_declare(
		data: object,
	): Result<Enum, string> {
		return zod_parse(Enum_ds, data).map((v) => {
			const new_e = new Enum();

			for (const [d, n] of v.variants) {
				new_e.associate(d, n);
			}

			return new_e;
		});
	}

	resolve(_t: Topic, level: AliasLevel): Result<Any, string> {
		let value;
		if (level.ident_type == IdentType.index) {
			if (level.ident == IdentActiveValue) {
				value = this.get_active();
			} else {
				value = this.get_variant(level.ident as number);
			}
		} else {
			value = this.m_lookup.get(level.ident as string);
		}

		if (!value) return err("Not Found");
		else return ok(new Message(value.name));
	}

	
	enumerate(parent: Alias, all: Alias[]): void {
		for (const i of this.m_variants.values()) {
			const current = new Alias(
				...parent,
				new AliasLevel(IdentType.name, i.name, false, Message.TYPE),
			);
			all.push(current);
		}
	}
}
Enum satisfies NetworkDeDeclare<Enum>;

/**
 * An ADT or tagged union. This is a {@link TaggedUnion} of {@link Any} and type ident {@link DataTypes_t}
 *
 * Usage:
 * ```js
 *	let adt = new ADT()
 *		.associate(0, "Group A Average", F32.from(0.1), F32.TYPE)
 *		.associate(1, "Group A", new Group()
 *			.add_value(F32.from(0.0), "Sensor 1", F32.TYPE)
 *			.add_value(F32.from(0.1), "Sensor 2", F32.TYPE)
 *			.add_value(F32.from(0.2), "Sensor 3", F32.TYPE),
 *		Group.TYPE
 *	);
 *	adt.set_active(1);
 * ```
 */
@RegisterDeclareDeserializer(DataTypes.ADT)
export class ADT extends TaggedUnion<Any> implements NetworkSerDeclare {
	public static readonly TYPE: DataTypes_t = DataTypes.ADT;
	public readonly TYPE: DataTypes_t = ADT.TYPE;

	/** Handles network serialize declare. */
	public network_serialize_declare(): object {
		const adt_dec: ADT_dt = { variants: [] };

		for (const v of this.m_variants.values()) {
			adt_dec.variants.push([
				v.discriminant,
				{
					name: v.name,
					type: v.value.TYPE,
					value: v.value.network_serialize_declare(),
				},
			]);
		}

		return adt_dec;
	}

	/** Handles network deserialize declare. */
	public static network_deserialize_declare(data: object): Result<ADT, string> {
		return zod_parse(ADT_ds, data).andThen((v) => {
			const new_adt = new ADT();

			for (const [d, e] of v.variants) {
				const inner_raw = network_deserialize_any_declare(
					e.type,
					e.value as object,
				);
				if (inner_raw.isErr()) return err(inner_raw._unsafeUnwrapErr());

				new_adt.associate(d, e.name, inner_raw._unsafeUnwrap());
			}

			return ok(new_adt);
		});
	}

	/** Handles network serialize update. */
	public override network_serialize_update(): object {
		return {
			...super.network_serialize_update(),
			value: this.m_active?.value.network_serialize_update(),
		} satisfies ADT_ut;
	}

	/** Handles network deserialize update. */
	public override network_deserialize_update(
		data: object,
	): Result<void, string> {
		return zod_parse(ADT_us, data)
			.andThrough((t) => super.network_deserialize_update(t))
			.andThen((t) => {
				if (t.value && this.m_active)
					return this.m_active.value.network_deserialize_update(t.value);
				else return ok();
			});
	}

	resolve(topic: Topic, level: AliasLevel): Result<Any, string> {
		let value;
		if (level.ident_type == IdentType.index) {
			if (level.ident == IdentActiveValue) {
				return ok(new ADTActiveVariant(this));
			} else {
				value = this.get_variant(level.ident as number);
			}
		} else {
			value = this.m_lookup.get(level.ident as string);
		}

		if (!value) return err("Not Found");
		if (level.type != undefined && level.type !== value.value.TYPE)
			return err("Type Mismatch");

		// hook topic update so if an inactive variant gets updated
		//	that update does not get propagated
		topic.add_update_interceptor((_topic, _ts) => {
			if (this.get_active()?.discriminant !== value.discriminant) {
				return err("In-active variant updated");
			}

			return ok();
		});

		return ok(value.value);
	}

	
	enumerate(parent: Alias, all: Alias[]): void {
		for (const i of this.m_variants.values()) {
			const current = new Alias(
				...parent,
				new AliasLevel(IdentType.name, i.name, false, i.value.TYPE),
			);
			all.push(current);
			i.value.enumerate?.(current, all)
		}
	}
}
ADT satisfies NetworkDeDeclare<ADT>;

export class ADTActiveVariant implements TypedData {
	public constructor(public adt: ADT) {}

	get TYPE(): DataTypes_t {
		return this.adt.get_active()?.value.TYPE ?? DataTypes.ADT;
	}

	set_numeric?(data: number | bigint): Result<void, string> {
		return (
			this.adt.get_active()?.value.set_numeric?.(data) ??
			err("Active type does not support set_numeric")
		);
	}
	set_string?(data: string): Result<void, string> {
		return (
			this.adt.get_active()?.value.set_string?.(data) ??
			err("Active type does not support set_string")
		);
	}
	into_numeric?(): Result<NumberSized<number | bigint> | undefined, string> {
		return (
			this.adt.get_active()?.value.into_numeric?.() ??
			err("Active type does not support int_numeric")
		);
	}
	into_string?(): Result<string | undefined, string> {
		return (
			this.adt.get_active()?.value.into_string?.() ??
			err("Active type does not support into_string")
		);
	}
	resolve(topic: Topic, level: AliasLevel): Result<Any, string> {
		return (
			this.adt.get_active()?.value.resolve(topic, level) ??
			err("No active type to resolve")
		);
	}
	network_deserialize_update(data: object): Result<void, string> {
		return (
			this.adt.get_active()?.value.network_deserialize_update(data) ??
			err("No active type to deserialize update")
		);
	}
	network_serialize_update(): object {
		return this.adt.get_active()?.value.network_serialize_update() ?? {};
	}
	network_serialize_declare(): object {
		return this.adt.get_active()?.value.network_serialize_declare() ?? {};
	}
}
