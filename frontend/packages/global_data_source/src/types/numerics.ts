import { err, ok, type Result } from "neverthrow";
import { type DataTypes_t, DataTypes } from "../literals.js";
import {
	type Message_dt,
	zod_parse,
	NumberNorInteger_us,
	type NumberNorInteger_ut,
	NumberBigInteger_us,
	zod_encode,
	type NumberBigInteger_ut,
	NumberDecimal_us,
	type NumberDecimal_ut,
} from "../network_schema.ts";
import {
	type NetworkSerDeclare,
	type NetworkDeUpdate,
	type NetworkSerUpdate,
	type NetworkDeDeclare,
	RegisterDeclareDeserializer,
} from "../network_serialize.ts";
import type { AliasLevel } from "../topic/alias.ts";
import type { Any, TypedData } from "./typed_data.ts";
import type { Topic } from "../topic/topic.ts";

/**
 * Errors thrown by numeric types
 */
export const NumericError = {
	ErrNumberTooSmall: "Number is too small",
	ErrNumberTooBig: "Number is too big",
	ErrNotAnInteger: "Not an integer",
	ErrNotFinite: "Not a finite number",
} as const;
export type NumericError_t = (typeof NumericError)[keyof typeof NumericError];

/**
 * Type describing an integer
 */
export type NumberInteger = NumberNorInteger | NumberBigInteger;

export type NumberNumeric = NumberDecimal | NumberInteger;

/**
 * A number with an upper and lower bound
 *
 * `Repr` can be either number or bigint
 */
export abstract class NumberSized<Repr extends number | bigint>
	implements TypedData, NetworkSerDeclare, NetworkSerUpdate
{
	declare private m_n: Repr;
	declare protected readonly m_max: Repr;
	declare protected readonly m_min: Repr;
	public TYPE: DataTypes_t;

	/** Initializes the instance. */
	protected constructor(type: DataTypes_t, init: Repr, max: Repr, min: Repr) {
		this.TYPE = type;
		this.m_n = init;
		this.m_max = max;
		this.m_min = min;
	}

	/**
	 * gets the raw value stored within this number
	 * @returns the raw value
	 */
	public get(): Repr {
		return this.m_n;
	}

	/**
	 * Sets the value of this number while also checking size
	 *
	 * @param n the value to set to
	 * @returns Ok if success, {@link NumericError_t} if n out of range
	 */
	public checked_set(n: Repr): Result<this, NumericError_t> {
		if (n > this.m_max) return err(NumericError.ErrNumberTooBig);
		if (n < this.m_min) return err(NumericError.ErrNumberTooSmall);
		this.m_n = n;

		return ok(this);
	}

	/** Handles network serialize declare. */
	public network_serialize_declare(): object {
		return {} satisfies Message_dt;
	}

	public abstract network_deserialize_update(
		data: object,
	): Result<void, string>;
	public abstract network_serialize_update(): object;

	set_numeric(data: number | bigint): Result<void, string> {
		if (typeof data != typeof this.m_n)
			return err("Numeric: Data Type Mismatch");
		else
			return this.checked_set(data as Repr) as Result<
				unknown,
				string
			> as Result<void, string>;
	}

	into_numeric(): Result<NumberSized<number | bigint>, string> {
		return ok(this);
	}
	into_string(): Result<string, string> {
		return ok(this.get().toString());
	}

	resolve(_t: Topic, _level: AliasLevel): Result<Any, string> {
		return err("Primitive, unable to resolve further");
	}
}

export interface From<T extends number | bigint, S extends NumberSized<T>> {
	/**
	 * Create from a number
	 *
	 * @param n the number
	 * @returns ok if number fits within range, NumericError if not
	 */
	from(n: T): Result<S, NumericError_t>;
}

/**
 * A normal integer (not large or super small -- aka not any of the 64bit or above data types).
 * Implemented using `number`
 */
export class NumberNorInteger
	extends NumberSized<number>
	implements NetworkDeUpdate, NetworkSerUpdate
{
	/** Handles checked set. */
	public override checked_set(n: number): Result<this, NumericError_t> {
		if (!Number.isSafeInteger(n)) return err(NumericError.ErrNotAnInteger);
		return super.checked_set(n);
	}

	/** Handles network deserialize update. */
	public network_deserialize_update(data: object): Result<void, string> {
		return zod_parse(NumberNorInteger_us, data).andThen((v) =>
			this.checked_set(v.int).mapErr((e) => String(e)),
		) as Result<unknown, string> as Result<void, string>;
	}

	/** Handles network serialize update. */
	public network_serialize_update(): object {
		return {
			int: this.get(),
		} satisfies NumberNorInteger_ut;
	}
}

/**
 * A big integer, supporting infinite underlying range. Implemented using `bigint`
 */
export class NumberBigInteger
	extends NumberSized<bigint>
	implements NetworkDeUpdate, NetworkSerUpdate
{
	/** Handles network deserialize update. */
	public network_deserialize_update(data: object): Result<void, string> {
		return zod_parse(NumberBigInteger_us, data).andThen((v) =>
			this.checked_set(v.big).mapErr((e) => String(e)),
		) as Result<unknown, string> as Result<void, string>;
	}

	/** Handles network serialize update. */
	public network_serialize_update(): object {
		return zod_encode(NumberBigInteger_us, {
			big: this.get(),
		} satisfies NumberBigInteger_ut);
	}
}

/**
 * A decimal number, implemented using `number`
 */
export class NumberDecimal
	extends NumberSized<number>
	implements NetworkDeUpdate, NetworkSerUpdate
{
	/** Handles checked set. */
	public override checked_set(n: number): Result<this, NumericError_t> {
		if (!Number.isFinite(n)) return err(NumericError.ErrNotFinite);
		return super.checked_set(n);
	}

	/** Handles network deserialize update. */
	public network_deserialize_update(data: object): Result<void, string> {
		return zod_parse(NumberDecimal_us, data).andThen((v) =>
			this.checked_set(v.decimal).mapErr((e) => String(e)),
		) as Result<unknown, string> as Result<void, string>;
	}

	/** Handles network serialize update. */
	public network_serialize_update(): object {
		return {
			decimal: this.get(),
		} satisfies NumberDecimal_ut;
	}
}

/**
 * 32bit signed integer
 *
 * To create, call:
 * ```
 * let i32 = I32.from(number);
 * ```
 */
@RegisterDeclareDeserializer(DataTypes.I32)
export class I32 extends NumberNorInteger {
	public static readonly TYPE: DataTypes_t = DataTypes.I32;
	public static readonly MAX: number = 2 ** 31 - 1;
	public static readonly MIN: number = -(2 ** 31);

	/** Initializes the instance. */
	private constructor() {
		super(I32.TYPE, 0, I32.MAX, I32.MIN);
	}

	/** Handles from. */
	public static from(n: number): Result<I32, NumericError_t> {
		return new I32().checked_set(n);
	}

	/** Handles network deserialize declare. */
	public static network_deserialize_declare(
		_data: object,
	): Result<I32, string> {
		return ok(new I32());
	}
}
I32 satisfies NetworkDeDeclare<I32>;
I32 satisfies From<number, I32>;

/**
 * 16bit signed integer
 *
 * To create, call:
 * ```
 * let i16 = I16.from(number);
 * ```
 */
@RegisterDeclareDeserializer(DataTypes.I16)
export class I16 extends NumberNorInteger {
	public static readonly TYPE: DataTypes_t = DataTypes.I16;
	public static readonly MAX: number = 2 ** 15 - 1;
	public static readonly MIN: number = -(2 ** 15);

	/** Initializes the instance. */
	private constructor() {
		super(I16.TYPE, 0, I16.MAX, I16.MIN);
	}

	/** Handles from. */
	public static from(n: number): Result<I16, NumericError_t> {
		return new I16().checked_set(n);
	}

	/** Handles network deserialize declare. */
	public static network_deserialize_declare(
		_data: object,
	): Result<I16, string> {
		return ok(new I16());
	}
}
I16 satisfies NetworkDeDeclare<I16>;
I16 satisfies From<number, I16>;

/**
 * 64bit signed integer
 *
 * To create, call:
 * ```
 * let i64 = I64.from(bigint);
 * ```
 */
@RegisterDeclareDeserializer(DataTypes.I64)
export class I64 extends NumberBigInteger {
	public static readonly TYPE: DataTypes_t = DataTypes.I64;
	public static readonly MAX: bigint = 2n ** 63n - 1n;
	public static readonly MIN: bigint = -(2n ** 63n);

	/** Initializes the instance. */
	private constructor() {
		super(I64.TYPE, 0n, I64.MAX, I64.MIN);
	}

	/** Handles from. */
	public static from(n: bigint): Result<I64, NumericError_t> {
		return new I64().checked_set(n);
	}

	/** Handles network deserialize declare. */
	public static network_deserialize_declare(
		_data: object,
	): Result<I64, string> {
		return ok(new I64());
	}
}
I64 satisfies NetworkDeDeclare<I64>;
I64 satisfies From<bigint, I64>;

/**
 * 16bit unsigned integer
 *
 * To create, call:
 * ```
 * let u16 = U16.from(number);
 * ```
 */
@RegisterDeclareDeserializer(DataTypes.U16)
export class U16 extends NumberNorInteger {
	public static readonly TYPE: DataTypes_t = DataTypes.U16;
	public static readonly MAX: number = 2 ** 16 - 1;
	public static readonly MIN: number = 0;

	/** Initializes the instance. */
	private constructor() {
		super(U16.TYPE, 0, U16.MAX, U16.MIN);
	}

	/** Handles from. */
	public static from(n: number): Result<U16, NumericError_t> {
		return new U16().checked_set(n);
	}

	/** Handles network deserialize declare. */
	public static network_deserialize_declare(
		_data: object,
	): Result<U16, string> {
		return ok(new U16());
	}
}
U16 satisfies NetworkDeDeclare<U16>;
U16 satisfies From<number, U16>;

/**
 * 32bit unsigned integer
 *
 * To create, call:
 * ```
 * let u32 = U32.from(number);
 * ```
 */
@RegisterDeclareDeserializer(DataTypes.U32)
export class U32 extends NumberNorInteger {
	public static readonly TYPE: DataTypes_t = DataTypes.U32;
	public static readonly MAX: number = 2 ** 32 - 1;
	public static readonly MIN: number = 0;

	/** Initializes the instance. */
	private constructor() {
		super(U32.TYPE, 0, U32.MAX, U32.MIN);
	}

	/** Handles from. */
	public static from(n: number): Result<U32, NumericError_t> {
		return new U32().checked_set(n);
	}

	/** Handles network deserialize declare. */
	public static network_deserialize_declare(
		_data: object,
	): Result<U32, string> {
		return ok(new U32());
	}
}
U32 satisfies NetworkDeDeclare<U32>;
U32 satisfies From<number, U32>;

/**
 * 64bit unsigned integer
 *
 * To create, call:
 * ```
 * let u64 = U64.from(bigint);
 * ```
 */
@RegisterDeclareDeserializer(DataTypes.U64)
export class U64 extends NumberBigInteger {
	public static readonly TYPE: DataTypes_t = DataTypes.U64;
	public static readonly MAX: bigint = 2n ** 64n - 1n;
	public static readonly MIN: bigint = 0n;

	/** Initializes the instance. */
	private constructor() {
		super(U64.TYPE, 0n, U64.MAX, U64.MIN);
	}

	/** Handles from. */
	public static from(n: bigint): Result<U64, NumericError_t> {
		return new U64().checked_set(n);
	}

	/** Handles network deserialize declare. */
	public static network_deserialize_declare(
		_data: object,
	): Result<U64, string> {
		return ok(new U64());
	}
}
U64 satisfies NetworkDeDeclare<U64>;
U64 satisfies From<bigint, U64>;

/**
 * 32bit IEEE 754 single precision decimal
 *
 * To create, call:
 * ```
 * let f32 = F32.from(number);
 * ```
 */
@RegisterDeclareDeserializer(DataTypes.F32)
export class F32 extends NumberDecimal {
	public static readonly TYPE: DataTypes_t = DataTypes.F32;
	public static readonly MAX: number = Math.fround((2 - 2 ** -23) * 2 ** 127);
	public static readonly MIN: number = Math.fround(-(2 - 2 ** -23) * 2 ** 127);

	/** Initializes the instance. */
	private constructor() {
		super(F32.TYPE, 0, F32.MAX, F32.MIN);
	}

	/** Handles checked set. */
	public override checked_set(n: number): Result<this, NumericError_t> {
		return super.checked_set(Math.fround(n));
	}

	/** Handles from. */
	public static from(n: number): Result<F32, NumericError_t> {
		return new F32().checked_set(n);
	}

	/** Handles network deserialize declare. */
	public static network_deserialize_declare(
		_data: object,
	): Result<F32, string> {
		return ok(new F32());
	}
}
F32 satisfies NetworkDeDeclare<F32>;
F32 satisfies From<number, F32>;

/**
 * 64bit IEEE 754 single precision decimal.
 *
 * This is equivalent to `number`
 *
 * To create, call:
 * ```
 * let f64 = F64.from(number);
 * ```
 */
@RegisterDeclareDeserializer(DataTypes.F64)
export class F64 extends NumberDecimal {
	public static readonly TYPE: DataTypes_t = DataTypes.F64;
	// JS number is IEEE 754 binary64
	public static readonly MAX: number = Number.MAX_VALUE;
	public static readonly MIN: number = -Number.MAX_VALUE; // MIN_VALUE is not actually min

	/** Initializes the instance. */
	private constructor() {
		super(F64.TYPE, 0, F64.MAX, F64.MIN);
	}

	/** Handles from. */
	public static from(n: number): Result<F64, NumericError_t> {
		return new F64().checked_set(n);
	}

	/** Handles network deserialize declare. */
	public static network_deserialize_declare(
		_data: object,
	): Result<F64, string> {
		return ok(new F64());
	}
}
F64 satisfies NetworkDeDeclare<F64>;
F64 satisfies From<number, F64>;
