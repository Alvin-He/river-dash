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
import { NumberSized } from "./numerics.ts";
import { type TypedData, type Any } from "./typed_data.ts";
import { IdentType, type AliasLevel } from "../alias/alias.ts";

/**
 * An TaggedUnion. (aka ADT)
 */
export abstract class TaggedUnion<T, TIdent>
	implements TypedData, NetworkSerUpdate, NetworkDeUpdate, NetworkSerDeclare
{
	declare protected m_variants: Map<number, TUVariant<T, TIdent>>;
	declare protected m_active: TUVariant<T, TIdent> | undefined;
	declare public abstract TYPE: DataTypes_t;

	public abstract resolve(level: AliasLevel): Result<Any, string>;
	public abstract network_serialize_declare(): object;

	/**
	 * Create a new tagged union
	 */
	public constructor() {
		this.m_variants = new Map();
		this.m_active = undefined;
	}

	/**
	 * Associate a discriminant to a value
	 *
	 * @param discriminant discriminant of value
	 * @param value value to associate to
	 * @param type the type for this value
	 * @returns `this` TaggedUnion for method chaining
	 */
	public associate(
		discriminant: number,
		name: string,
		value: T,
		type: TIdent,
	): TaggedUnion<T, TIdent> {
		const variant: TUVariant<T, TIdent> = {
			parent: this,
			name,
			discriminant,
			type,
			value,
		};

		this.m_variants.set(discriminant, variant);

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
	public set_active(variant: TUVariant<T, TIdent>): Result<null, string>;
	public set_active(ident: number | TUVariant<T, TIdent>): Result<null, string>;
	/** Set active. */
	public set_active(
		ident: number | TUVariant<T, TIdent>,
	): Result<null, string> {
		let variant: TUVariant<T, TIdent>;
		if (typeof ident === "number") {
			const r = this.get_variant(ident);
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
	public get_active(): TUVariant<T, TIdent> | undefined {
		return this.m_active;
	}

	/** Enumerate declared variants without selecting an active value. */
	public get_variants(): readonly TUVariant<T, TIdent>[] {
		return Array.from(this.m_variants.values());
	}

	/**
	 * Find a variant associated with a discriminant
	 *
	 * @param discriminant the discriminant to look up
	 * @returns the variant or undefined if not found
	 */
	public get_variant(discriminant: number): TUVariant<T, TIdent> | undefined {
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

	into_numeric(): NumberSized<number | bigint> | undefined {
		return undefined;
	}
	into_string(): string | undefined {
		return this.get_active()?.name ?? "";
	}
}

/**
 * A TaggedUnion Variant
 */
export interface TUVariant<T, TIdent> {
	/** The TaggedUnion this Variant is under */
	parent: TaggedUnion<T, TIdent>;
	/** This variant's discriminant */
	discriminant: number;
	/** This variant's name */
	name: string;
	/** This variant's type. If used as an enum, this'll be the same for all Variants */
	type: TIdent;
	/** The value of this variant */
	value: T;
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
export class Enum extends TaggedUnion<void, void> implements NetworkSerDeclare {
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

	resolve(level: AliasLevel): Result<Any, string> {
		let value = undefined;
		if (level.ident_type == IdentType.index) {
			value = this.get_variant(level.ident as number);
		} else {
			const name = level.ident as string;
			for (const v of this.get_variants()) {
				if (v.name === name) {
					value = v;
					break;
				}
			}
		}

		if (!value) return err("Not Found");
		else return ok(new Message(value.name));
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
export class ADT
	extends TaggedUnion<Any, DataTypes_t>
	implements NetworkSerDeclare
{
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
					type: v.type,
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

				new_adt.associate(d, e.name, inner_raw._unsafeUnwrap(), e.type);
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

	resolve(level: AliasLevel): Result<Any, string> {
		let value = undefined;
		if (level.ident_type == IdentType.index) {
			value = this.get_variant(level.ident as number);
		} else {
			const name = level.ident as string;
			for (const v of this.get_variants()) {
				if (v.name === name) {
					value = v;
					break;
				}
			}
		}

		if (!value) return err("Not Found");
		else return ok(value.value);
	}
}
ADT satisfies NetworkDeDeclare<ADT>;
