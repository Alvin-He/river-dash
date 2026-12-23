import { Result, err, ok } from "neverthrow";
import { type DataTypes_t, DataTypes } from "../literals.ts";
import { zod_parse, Message_us, type Message_dt } from "../network_schema.ts";
import {
	type NetworkSerUpdate,
	type NetworkDeUpdate,
	type NetworkSerDeclare,
	type NetworkDeDeclare,
	RegisterDeclareDeserializer,
} from "../network_serialize.ts";
import type { AliasLevel } from "../topic/alias.ts";
import type { Any, TypedData } from "./typed_data.ts";
import type { Topic } from "../topic/topic.ts";

/**
 * A String Message. This can be used to represent any textual data or JSON.
 *
 * If you do use a Message to represent you own data, you must perform your
 * own data validation. This class does not provide any validation except that
 * you get a string.
 *
 * To create, call:
 * ```
 * let msg = new Message("Hello World");
 * ```
 * or
 * ```
 * let empty_msg = new Message();
 * ```
 */
@RegisterDeclareDeserializer(DataTypes.Message)
export class Message
	implements TypedData, NetworkSerUpdate, NetworkDeUpdate, NetworkSerDeclare
{
	public static readonly TYPE: DataTypes_t = DataTypes.Message;
	public TYPE = Message.TYPE;
	declare private m_value: string;

	/**
	 * Create a Message.
	 */
	public constructor();
	/**
	 * Create a Message with an initial string
	 * @param value the initial value
	 */
	public constructor(value: string);
	/** Initializes the instance. */
	public constructor(value?: string) {
		this.m_value = value ?? "";
	}

	/**
	 * Gets the current data
	 *
	 * @returns the current string
	 */
	public get(): string {
		return this.m_value;
	}

	/**
	 * Sets the underlying data
	 *
	 * @param value the new value
	 */
	public set(value: string) {
		this.m_value = value;
	}

	/** Handles network serialize update. */
	public network_serialize_update(): object {
		return { str: this.get() };
	}
	/** Handles network deserialize update. */
	public network_deserialize_update(data: object): Result<void, string> {
		return zod_parse(Message_us, data).map((v) => {
			this.set(v.str);
		});
	}
	/** Handles network serialize declare. */
	public network_serialize_declare(): object {
		return {} satisfies Message_dt;
	}

	/** Handles network deserialize declare. */
	public static network_deserialize_declare(
		_data: object,
	): Result<Message, string> {
		return ok(new Message());
	}

	public set_string(data: string): Result<void, string> {
		this.set(data);
		return ok();
	}

	public into_string(): Result<string | undefined, string> {
		return ok(this.get());
	}

	resolve(_t: Topic, _level: AliasLevel): Result<Any, string> {
		return err("Primitive, unable to resolve further");
	}
}
Message satisfies NetworkDeDeclare<Message>;
