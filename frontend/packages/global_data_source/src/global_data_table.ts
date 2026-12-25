import "temporal-polyfill/global";
import { err, ok, Result } from "neverthrow";
import { Topic } from "./topic/topic.ts";
import {
	NetworkStreamMessage,
	NetworkTopicStream,
	TransportNothing,
	TransportWebsocket,
	type Transport,
} from "./network_stream.ts";
import {
	network_deserialize_any_declare,
	type NetworkDeUpdate,
	type NetworkSerDeclare,
	type NetworkSerUpdate,
} from "./network_serialize.ts";
import { type Any } from "./types/typed_data.ts";
import {
	Topic_ds,
	Topic_us,
	zod_encode,
	zod_parse,
	type Topic_dt,
	type Topic_ut,
} from "./network_schema.ts";
import { NetworkStreamMessageType } from "./literals.ts";
import { Temporal } from "temporal-polyfill";
import { Alias, AliasLevel, IdentType } from "./topic/alias.ts";

/** internal topic tracking structure */
class RootTopicState
	implements NetworkSerUpdate, NetworkDeUpdate, NetworkSerDeclare
{
	/** Name of the topic */
	public name: string;

	/** The underlying data of the topic
	 *
	 *  This is always defined, although if a topic doesn't have an update yet
	 *		it's internal data is undefined.
	 */
	public value: Any;

	/** The last updated time of the topic or one of it's sub topics */
	public last_update_time: Temporal.Instant | undefined;

	/** Tacking of all Topic instances that link to this root topic state*/
	public instances = new Array<WeakRef<Topic>>();

	/** Is this topic local */
	public is_local = true;

	/** call back to notify remote  */
	public notify_remote: (self: RootTopicState) => void;

	/** Initializes the instance. */
	constructor(
		name: string,
		is_local: boolean,
		remote_notifier: (self: RootTopicState) => void,
		init_or_declaration: Any,
		init_ts?: Temporal.Instant,
	) {
		this.name = name;
		this.value = init_or_declaration;
		this.is_local = is_local;
		this.notify_remote = remote_notifier;

		if (init_ts != undefined) {
			this.last_update_time = init_ts;
		}
	}

	/** Gets a new topic */
	public get_new_instance(alias?: Alias): Topic {
		const t = new Topic(
			alias ??
				new Alias(
					new AliasLevel(IdentType.name, this.name, false, this.value.TYPE),
				),
			(topic, ts) => ok(this.notify(topic, ts)),
			this.value,
			this.last_update_time,
		);

		this.instances.push(new WeakRef(t));

		return t;
	}

	/** Notify this topic and all sub topics that an update has occurred
	 *
	 * @param from - indicate which topic the update is from, this topic will not receive the update.
	 * 	If undefined, then the update is from remote peers
	 * @param ts - the time stamp in which the topic is updated
	 */
	public notify(from: Topic | undefined, ts: Temporal.Instant) {
		this.last_update_time = ts;

		this.instances = this.instances.reduce((accum: WeakRef<Topic>[], i) => {
			const t = i.deref();
			if (t != undefined) {
				if (t !== from) t.notify_updated(ts);
				accum.push(i);
			}

			return accum;
		}, []);

		if (from != undefined && !this.is_local) this.notify_remote(this);
	}

	/** Handles network serialize update. */
	public network_serialize_update(): object {
		if (this.last_update_time === undefined) return {} satisfies Topic_ut;

		return zod_encode(Topic_us, {
			data: this.value.network_serialize_update(),
			ts: this.last_update_time,
		} satisfies Topic_ut);
	}

	/** Handles network deserialize update. */
	public network_deserialize_update(data: object): Result<void, string> {
		return zod_parse(Topic_us, data)
			.andThrough((t) => {
				if (!t.ts || t.data === undefined)
					return err("Missing topic update data or timestamp");

				return this.value.network_deserialize_update(t.data as object);
			})
			.map((t) => {
				this.notify(undefined, t.ts);
			});
	}

	/** Handles network serialize declare. */
	public network_serialize_declare(): object {
		return {
			name: this.name,
			type: this.value.TYPE,
			declaration: this.value.network_serialize_declare(),
		} satisfies Topic_dt;
	}

	/** Handles network deserialize declare. */
	public static network_deserialize_declare(
		data: object,
		remote_notifier: (self: RootTopicState) => void,
	): Result<RootTopicState, string> {
		return zod_parse(Topic_ds, data)
			.andThen((t) =>
				network_deserialize_any_declare(t.type, t.declaration as object).map(
					(r) => {
						return { ...t, declaration: r };
					},
				),
			)
			.map((t) => {
				const topic = new RootTopicState(
					t.name,
					false,
					remote_notifier,
					t.declaration,
					undefined,
				);
				return topic;
			});
	}
}

/**
 * Global Data Table that provides communication and data flow within RiverDash.
 */
export class GlobalDataTable<T extends Transport> extends EventTarget {
	private m_topic_stream_endpoint: NetworkTopicStream<T>;
	// Name - Topic
	private m_topic_registry = new Map<string, RootTopicState>();
	// cache of all enumerated fields, this is invalided if a topic is deleted or have
	// it's declaration changed.
	private m_enumerated_fields = new Array<Alias>();

	/**
	 * Creates a new GlobalDataTable. Typically you don't need to call this.
	 * 	Instead use the default initialized `GDT` global singleton directly.
	 *
	 * @param topic_stream the network stream that this topic uses to replicate data
	 */
	public constructor(topic_stream: NetworkTopicStream<T>) {
		super();

		this.m_topic_stream_endpoint = topic_stream;

		topic_stream.set_on_msg((msg) => {
			if (msg.type === NetworkStreamMessageType.Declare) {
				RootTopicState.network_deserialize_declare(
					msg.data as object,
					this.notify_remote.bind(this),
				).match(
					(t) => this.declare_new_topic(t),
					(e) => console.log(e),
				);
			} else {
				const topic = this.m_topic_registry.get(msg.name);
				if (topic == undefined) {
					console.warn("WARN: Unknown/Undeclared topic received!");
					return;
				}

				topic
					.network_deserialize_update(msg.data as object)
					.mapErr((e) =>
						console.error(
							`GDT update parse failed for topic "${msg.name}":`,
							e,
						),
					);
			}
		});

		// topic_stream.set_on_receive_error(() => {;});
		topic_stream.start();
	}

	/** Stop this table's stream when replacing the application-wide provider. */
	public dispose(): void {
		this.m_topic_stream_endpoint.dispose();
	}

	/** Replace the transport while retaining this table and its topic registry. */
	public replace_transport(transport: T): void {
		this.m_topic_stream_endpoint.replace_transport(transport);
	}

	/**
	 * Gets a root topic by name
	 *
	 * - {@link Errors.ErrNotFound} when the topic does not exist
	 *
	 * @param name the name of the topic
	 * @returns Topic if okay, Error if not
	 */
	public get_topic(name: string): Result<Topic, Errors_t> {
		const state = this.m_topic_registry.get(name);
		// no topic
		if (state == undefined) {
			return err(Errors.ErrNotFound);
		}

		return ok(state.get_new_instance());
	}

	/**
	 * Enumerate all subfields of a topic, useful for getting what a topic has available
	 * 
	 * This function along with {@link get_all_topics()} should allow you to index all
	 *  possible alias, along with what data they are pointing to. 
	 *
	 * *Note: This function always performs a O(N^2) search for fields. If you just need 
	 *   all the fields existing on a GDT then please use {@link get_all_aliases()} that 
	 *   is amortized to O(1) using caches.* 
	 * 
	 * @param name the name of the root topic
	 * @returns an array of all aliases under this topic name, including it self.
	 *  Returns undefined if root topic name does not exist
	 */
	public enumerate_topic(name: string): Alias[] | undefined {
		const state = this.m_topic_registry.get(name);

		// no topic
		if (state == undefined) {
			return undefined;
		}

		const parent = new Alias(
			new AliasLevel(IdentType.name, name, false, state.value.TYPE),
		);
		const all = [parent];

		return state.value.enumerate?.(parent, all) ?? all;
	}

	/**
	 * Create a new topic
	 *
	 * To initialize this newly created topic, open it using either
	 *  {@link get_topic()} or {@link resolve_alias()} then set/modify the topic
	 *  and send a notification.
	 *
	 * @param name the name of the new topic
	 * @param is_local weather or not the topic is local only, default false
	 * @param init_data_or_declaration Initial data or declaration of type contents
	 * @param init_ts Optional - Initial timestamp.
	 *
	 */
	public create_topic(
		name: string,
		is_local: boolean,
		init_data_or_declaration: Any,
		init_ts?: Temporal.Instant,
	): void {
		const state = new RootTopicState(
			name,
			is_local,
			this.notify_remote.bind(this),
			init_data_or_declaration,
			init_ts,
		);

		this.declare_new_topic(state);

		// when topic is otn
		if (!is_local) {
			this.m_topic_stream_endpoint.stream_send_message(
				new NetworkStreamMessage(
					name,
					NetworkStreamMessageType.Declare,
					state.network_serialize_declare(),
				),
			);

			if (init_ts != undefined) {
				this.m_topic_stream_endpoint.stream_send_message(
					new NetworkStreamMessage(
						name,
						NetworkStreamMessageType.Update,
						state.network_serialize_update(),
					),
				);
			}
		}
	}

	/**
	 * Get all topics
	 *
	 * @returns Get an array of all topic names
	 */
	public get_all_topics(): string[] {
		return Array.from(this.m_topic_registry.keys());
	}

	/**
	 * Gets all existing aliases
	 * 
	 * @returns An array of all currently declared fields
	 */
	public get_all_aliases(): readonly Alias[] {
		return this.m_enumerated_fields;
	}

	/**
	 * Attempt to resolve an alias into a topic using this GDT
	 *
	 * @param alias the alias
	 * @returns ok if resolved, err if type mismatch
	 *
	 * If ok returns undefined, then the root topic is unavailable and it is possible
	 * to potentially resolve this alias into an actual Topic in the future
	 *
	 * If err returned, then a type mismatch between the alias and topic is detected.
	 * Any alias resolutions will fail from this point on  
	 */
	public resolve_alias(alias: Alias): Result<Topic | undefined, string> {
		const root = alias[0];

		if (root == undefined) return err("No root level / Empty Alias");
		if (root.ident_type != IdentType.name)
			return err("Root Level Topics must be identified by name");

		const state = this.m_topic_registry.get(root.ident as string);
		if (state == undefined)
			return err(`Root Level ${root.ident} does not exist`);

		const topic = state.get_new_instance(alias);
		let val = topic.get_data_reference();
		if (root.type != undefined && root.type !== val.TYPE)
			return err("Type Mismatch");

		let i;
		for (i = 1; i < alias.length; i++) {
			let error: string | undefined = undefined;
			if (
				!val.resolve(topic, alias[i]!).match(
					(v) => {
						val = v;
						topic.replace_data(v);
						return true;
					},
					(e) => {
						error = e;
						return false;
					},
				)
			)
				return err(error ?? "Type mismatch");
		}

		return ok(topic);
	}

	/** sends a topic update message using the current transport */
	private notify_remote(topic: RootTopicState) {
		this.m_topic_stream_endpoint.stream_send_message(
			new NetworkStreamMessage(
				topic.name,
				NetworkStreamMessageType.Update,
				topic.network_serialize_update(),
			),
		);
	}

	// called to add a new topic to the registry
	private declare_new_topic(entry: RootTopicState) {
		const existing = this.m_topic_registry.get(entry.name);

		// redeclaring / redefining an existing topic
		// dunno a use case for this for now, but it exists just in case
		if (existing) {
			existing.is_local = false;
			console.warn(`Topic ${existing.name} redeclared.`);
			return;
		}

		this.m_topic_registry.set(entry.name, entry);

		const enumerations = this.enumerate_topic(entry.name);
		if (enumerations == undefined) {
			throw new Error("Topic was just declared.");
		}
		this.m_enumerated_fields.push(...enumerations);

		this.dispatchEvent(new EventTopicDeclared(entry.name, enumerations));
	}
}

/**
 * Errors generated by GlobalDataTable
 */
export const Errors = {
	/** Topic does not exist */
	ErrNotFound: "Topic Not Found",
} as const;
export type Errors_t = (typeof Errors)[keyof typeof Errors];

/**
 * Global {@link GlobalDataTable} Instance. Use this object unless you need a custom table.
 * The read-only stream is enabled by default for local operator pages.
 * Demo sessions and explicit offline monitoring do not open a socket.
 * Viewer/tunnel devices are intentionally disconnected until proper stream
 * authorization exists at the Rust boundary.
 */
export function localStreamEnabled(
	location: Pick<Location, "hostname" | "port" | "protocol" | "search">,
): boolean {
	const params = new URLSearchParams(location.search);
	return (
		["localhost", "127.0.0.1"].includes(location.hostname) &&
		["5173", "4173"].includes(location.port) &&
		location.protocol === "http:" &&
		params.get("experimentalStream") !== "0"
	);
}

/** Creates default transport. */
export function createDefaultTransport(): Transport {
	if (typeof window !== "undefined" && localStreamEnabled(window.location)) {
		return new TransportWebsocket(new URL("ws://127.0.0.1:9090/stream/ws"));
	}
	return new TransportNothing();
}

export const GDT = new GlobalDataTable<Transport>(
	new NetworkTopicStream(createDefaultTransport()),
);

/** Replace the global transport.
 *
 * Note: This does not remove or undeclare already existing topics
 */
export function setGlobalTransport(transport: Transport): void {
	GDT.replace_transport(transport);
}

export class EventTopicDeclared extends Event {
	public static readonly TYPE: string = "RiverDash:EventTopicDeclared";

	/**
	 * The name of the topic that was updated.
	 */
	declare public readonly m_name: string;

	/**
	 * Enumerated fields of the newly declared topic
	 */
	declare public readonly m_enumerations: Alias[];

	/**
	 * Creates a new EventTopicDeclared
	 * @param name The topic name that was declared
	 * @param enumerations The field enumerations
	 */
	public constructor(name: string, enumerations: Alias[]) {
		super(EventTopicDeclared.TYPE);

		this.m_name = name;
		this.m_enumerations = enumerations;
	}

	/**
	 * Adds a listener of this type to an event
	 *
	 * @param target the EventTarget
	 * @param event_callback the event callback
	 * @returns Function to call to cancel this event
	 */
	public static add_listener_to(
		target: EventTarget,
		event_callback: (event: EventTopicDeclared) => void | Promise<void>,
	): () => void {
		target.addEventListener(
			EventTopicDeclared.TYPE,
			event_callback as (e: Event) => void,
		);

		return () =>
			target.removeEventListener(
				EventTopicDeclared.TYPE,
				event_callback as (e: Event) => void,
			);
	}
}
