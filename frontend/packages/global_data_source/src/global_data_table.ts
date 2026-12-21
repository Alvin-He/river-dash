import "temporal-polyfill/global";
import { err, ok, Result } from "neverthrow";
import "./topic.ts";
import { TopicRead, TopicRW, type TopicAny } from "./topic.ts";
import {
	NetworkStreamMessage,
	NetworkTopicStream,
	TransportNothing,
	TransportWebsocket,
	type Transport,
} from "./network_stream.ts";
import {
	network_deserialize_any_declare,
	type NetworkDeDeclare,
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
import type { TopicOpenMode_t, DataTypes_t } from "./literals.ts";
import { NetworkStreamMessageType, TopicOpenMode } from "./literals.ts";
import { Temporal } from "temporal-polyfill";

/**
 * Information describing a topic.
 *
 * For topics with children, setting any field on the children also updates the parent by references.
 */
export interface TopicInfo {
	/** Name of the topic */
	name: string;
	/** Mode the topic can be operated under */
	mode: TopicOpenMode_t;
	/** Type of the topic */
	type: DataTypes_t;
	/** The declaration of the type.
	 * Only the names & layout information are valid, all the data fields are filler values.
	 * Reading filler data from a declaration is undefined behavior.
	 *
	 * This is mostly intended for compound types like Enum, Group, Record, ADT to record their structure.
	 * */
	declaration: Any;
}

/** Last successfully decoded network update, not a connectivity assertion.
 * The wire payload is retained separately from GDT's mutable value objects.
 */
export interface RemoteTopicSample {
	readonly data: unknown;
	readonly sourceTimestampMs: number;
	readonly sourceTimestampNs: string;
	readonly receivedAtMs: number;
}

export interface RemoteTopicState {
	readonly info: TopicInfo;
	readonly sample: RemoteTopicSample | undefined;
	/** Historical declaration from a closed transport session. */
	readonly disconnected?: true;
}

/** Event emitted after a remote catalog change or successful network update. */
export const REMOTE_TOPIC_CHANGED = "RiverDash:RemoteTopicChanged";
/** The remote transport reported a receive failure. Cached samples are not live reports. */
export const REMOTE_STREAM_DISCONNECTED = "RiverDash:RemoteStreamDisconnected";

/** internal topic tracking structure */
class TopicRegistered
	implements NetworkSerUpdate, NetworkDeUpdate, NetworkSerDeclare
{
	info: TopicInfo;
	last_data: Any;
	last_data_ts: Temporal.Instant | undefined;

	read_instances = new Array<WeakRef<TopicRead<Any>>>();
	write_instances = 0;
	is_local = true;
	is_remote = false;
	remote_sample: RemoteTopicSample | undefined;

	/** Initializes the instance. */
	constructor(
		name: string,
		mode: TopicOpenMode_t,
		type: DataTypes_t,
		init_or_declaration: Any,
		init_ts?: Temporal.Instant,
		over_the_network = false,
	) {
		this.info = {
			name,
			mode,
			type,
			declaration: init_or_declaration,
		};
		this.last_data = init_or_declaration;
		this.last_data_ts = init_ts;
		this.is_local = !over_the_network;
	}

	/** update this topic */
	update(data: Any, ts: Temporal.Instant) {
		this.last_data = data;
		this.last_data_ts = ts;

		this.read_instances = this.read_instances.reduce(
			(accum: WeakRef<TopicRead<Any>>[], i) => {
				const t = i.deref();
				if (t != undefined) {
					t.notify_update(data, ts);
					accum.push(i);
				}

				return accum;
			},
			[],
		);
	}

	/** Handles network serialize update. */
	public network_serialize_update(): object {
		if (this.last_data_ts === undefined) return {} satisfies Topic_ut;

		return zod_encode(Topic_us, {
			data: this.last_data.network_serialize_update(),
			ts: this.last_data_ts,
		} satisfies Topic_ut);
	}

	/** Handles network deserialize update. */
	public network_deserialize_update(data: object): Result<void, string> {
		return zod_parse(Topic_us, data)
			.andThrough((t) => {
				// The protocol also permits an empty envelope. It is not a sample.
				if (!t.ts || t.data === undefined)
					return err("Missing topic update data or timestamp");
				return this.last_data.network_deserialize_update(t.data as object);
			})
			.map((t) => {
				// Capture the validated wire payload before publishing the update.
				if (this.is_remote) {
					this.remote_sample = {
						data: t.data,
						sourceTimestampMs: t.ts.epochMilliseconds,
						sourceTimestampNs: t.ts.epochNanoseconds.toString(),
						receivedAtMs: Date.now(),
					};
				}
				this.last_data_ts = t.ts;
				this.update(this.last_data, t.ts);
			});
	}

	/** Handles network serialize declare. */
	public network_serialize_declare(): object {
		return {
			name: this.info.name,
			mode: this.info.mode,
			type: this.info.type,
			declaration: this.info.declaration.network_serialize_declare(),
		} satisfies Topic_dt;
	}
	/** Handles network deserialize declare. */
	public static network_deserialize_declare(
		data: object,
	): Result<TopicRegistered, string> {
		return zod_parse(Topic_ds, data)
			.andThen((t) =>
				network_deserialize_any_declare(t.type, t.declaration as object).map(
					(r) => {
						return { ...t, declaration: r };
					},
				),
			)
			.map((t) => {
				const topic = new TopicRegistered(
					t.name,
					t.mode,
					t.type,
					t.declaration,
					undefined,
					true,
				);
				topic.is_remote = true;
				return topic;
			});
	}
}
TopicRegistered satisfies NetworkDeDeclare<TopicRegistered>;

/**
 * Global Data Table that provides communication and data flow within RiverDash.
 *
 * Typical Usage:
 *
 * 1. Subscribing / Getting / Writing Data:
 *	```js
 *	const [topic, setTopic] = useState<TopicRead<F32> | undefined>(undefined);
 *	const [state, setState] = useState(0);
 *
 *	// effect for getting an event
 *	useEffect(() => {
 *		return EventTopicInitialized.add_listener_to(GDT, (e: EventTopicInitialized) => {
 *			// check if the topic you want got initialized
 *			if (e.m_info.name !== "Topic Name") return;
 *
 *			// get topic
 *			const topic = GDT.get_topic(e.m_info.name, TopicOpenMode_t.Read).match(
 *				(t) => t,
 *				(e) => console.log(e),
 *			);
 *			if (topic == undefined) return;
 *
 *			// set topic
 *			setTopic(topic as TopicRead<F32>);
 *		});
 *	});
 *
 *	// effects for getting new event data
 *	useEffect(() => {
 *		// if no topic
 *		if (topic == undefined) return;
 *
 *		return EventTopicUpdate.add_listener_to<F32>(topic, (e) => {
 *			// sets state
 *			setState(e.m_data.get());
 *
 *			// or do something else with data
 *		});
 *	}, [topic]);
 *	```
 *
 * 2. Publishing / Declaring Topic
 * ```
 *	GDT.initialize_topic(
 *		"Topic Name",
 *		TopicOpenMode_t.ReadWrite,
 *		DataTypes.F32,
 *		F32.from(0)._unsafeUnwrap(),
 *		undefined,
 *		TopicOpenMode_t.Read,
 *	);
 *  // Then follow instructions for subscribing / writing data
 * ```
 *
 */
export class GlobalDataTable<T extends Transport> extends EventTarget {
	private m_topic_stream_endpoint: NetworkTopicStream<T>;
	// Name - Topic
	private m_topic_registry = new Map<string, TopicRegistered>();
	private m_topic_infos = new Map<string, TopicInfo>();
	private m_disconnected_topics = new Map<string, TopicInfo>();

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
				TopicRegistered.network_deserialize_declare(msg.data as object).match(
					(t) => this.declare_new_topic(t),
					(e) => console.log(e),
				);
			} else {
				const topic = this.m_topic_registry.get(msg.name);
				if (topic == undefined) {
					console.warn("WARN: Unknown/Undeclared topic received!");
					return;
				}

				const is_uninitialized = topic.last_data_ts == undefined;
				topic.network_deserialize_update(msg.data as object).match(
					() => {
						if (is_uninitialized)
							this.dispatchEvent(new EventTopicInitialized(topic.info));
						if (topic.is_remote)
							this.dispatchEvent(new Event(REMOTE_TOPIC_CHANGED));
					},
					(e) =>
						console.error(
							`GDT update parse failed for topic "${msg.name}":`,
							e,
						),
				);
			}
		});

		topic_stream.set_on_receive_error(() => {
			this.clear_remote_samples();
		});
		topic_stream.start();
	}

	/** Stop this table's stream when replacing the application-wide provider. */
	public dispose(): void {
		this.m_topic_stream_endpoint.dispose();
		this.clear_remote_samples();
	}

	/** Replace the transport while retaining this table and its topic registry. */
	public replace_transport(transport: T): void {
		this.clear_remote_samples();
		this.m_topic_stream_endpoint.replace_transport(transport);
	}

	/**
	 * Gets a topic by name
	 *
	 * Open Modes:
	 * - If a topic is in Read mode only, the it can only be opened under read mode.
	 * - If a topic is in either Write or ReadWrite mode, then R, W, RW modes are available.
	 * 		A topic can only be opened in Write or ReadWrite mode once.
	 *
	 * Note:
	 * 1. `Read` and `ReadWrite` modes will fail if the topic haven't been initialize with
	 * 	data yet. Watch {@link EventTopicInitialized} for topic initialization.
	 *
	 * 2. When opening a topic under {@link TopicOpenMode.ReadWrite}. A {@link Errors.ErrTooManyOpen}
	 * 	will be returned before {@link Errors.ErrNoDataYet} can be returned if the topic is
	 * 	uninitialized and the topic have already been opened under `Write`.
	 *
	 * Errors:
	 * - {@link Errors.ErrTooManyOpen} is thrown when attempting to open a topic in
	 * 		a writable mode more than once
	 * - {@link Errors.ErrNotAllowed} when opening read only topic in W or RW
	 * - {@link Errors.ErrNoDataYet} when opening a topic in read mode but it isn't
	 * 		initialized with data yet
	 * - {@link Errors.ErrNotFound} when the topic does not exist
	 *
	 * @param name the name of the topic
	 * @param mode the mode of the topic
	 * @returns Topic if okay, Error if not
	 */
	public get_topic(
		name: string,
		mode: typeof TopicOpenMode.Read,
	): Result<TopicRead<Any>, Errors_t>;
	public get_topic(
		name: string,
		mode: typeof TopicOpenMode.ReadWrite,
	): Result<TopicRW<Any>, Errors_t>;
	public get_topic(
		name: string,
		mode: typeof TopicOpenMode.ReadWriteMany,
	): Result<TopicRW<Any>, Errors_t>;
	/** Returns topic. */
	public get_topic(
		name: string,
		mode: TopicOpenMode_t,
	): Result<TopicAny<Any>, Errors_t> {
		const topic = this.m_topic_registry.get(name);
		// no topic
		if (topic == undefined) {
			return err(Errors.ErrNotFound);
		}

		// read mode
		if (mode === TopicOpenMode.Read) {
			// no data available when opening as read mode
			if (topic.last_data == undefined || topic.last_data_ts == undefined) {
				return err(Errors.ErrNoDataYet);
			}

			const t = new TopicRead(name, topic.last_data, topic.last_data_ts);
			topic.read_instances.push(new WeakRef(t));
			return ok(t);
		}

		// all below is read & write modes

		// bad mode (trying to open read mode topic as write mode)
		if (topic.info.mode === TopicOpenMode.Read)
			return err(Errors.ErrNotAllowed);

		// Single Read-Write mode, only one writer can be opened
		if (topic.info.mode === TopicOpenMode.ReadWrite) {
			// attempting to open a topic for write more than once
			if (topic.write_instances >= 1) return err(Errors.ErrTooManyOpen);
		} // else Many Read Write Mode

		// no data available yet
		// it is assumed that if you are opening as RW you must have either supplied init data
		// or you are using the immediately returned topic from initialize_topic
		if (topic.last_data == undefined || topic.last_data_ts == undefined) {
			return err(Errors.ErrNoDataYet);
		}

		const t = new TopicRW(
			name,
			topic.last_data,
			topic.last_data_ts,
			this.get_topic_data_setter(topic),
		);
		topic.read_instances.push(new WeakRef(t));
		topic.write_instances += 1;
		return ok(t);
	}

	/**
	 * Initializes a new topic
	 *
	 * @template D Optional - the data type of the topic. Undefined behavior if D is
	 * 	specified but does not match `type`
	 *
	 * @param name the name of the new topic
	 * @param mode the mode of the topic
	 * @param type the type of the topic
	 * @param init_data_or_declaration Initial data or declaration of type contents
	 * @param init_ts Optional - Initial timestamp.
	 * 	If provided then `init_data_or_declaration` is treated as an init.
	 * 	Otherwise it is a declaration.
	 * @param peer_mode Optional - Peer Access mode.
	 * 	If specified, this topic is declared across the network
	 *
	 * @returns void if mode == {@link TopicOpenMode.Read}; TopicRW<D> if mode ==
	 * 	{@link TopicOpenMode.ReadWrite} or {@link TopicOpenMode.ReadWriteMany}
	 */
	public initialize_topic(
		name: string,
		mode: typeof TopicOpenMode.Read,
		type: DataTypes_t,
		init_data_or_declaration: Any,
		init_ts?: Temporal.Instant,
		peer_mode?: TopicOpenMode_t,
	): void;
	public initialize_topic<D extends Any>(
		name: string,
		mode: typeof TopicOpenMode.ReadWrite | typeof TopicOpenMode.ReadWriteMany,
		type: DataTypes_t,
		init_data_or_declaration: D,
		init_ts?: Temporal.Instant,
		peer_mode?: TopicOpenMode_t,
	): TopicRW<D>;
	/** Creates topic. */
	public initialize_topic<D extends Any>(
		name: string,
		mode: TopicOpenMode_t,
		type: DataTypes_t,
		init_data_or_declaration: D,
		init_ts?: Temporal.Instant,
		peer_mode?: TopicOpenMode_t,
	): TopicRW<D> | void {
		const over_network = peer_mode !== undefined;
		const topic = new TopicRegistered(
			name,
			mode,
			type,
			init_data_or_declaration,
			init_ts,
			over_network,
		);

		this.declare_new_topic(topic);

		// is topic initialized with value
		if (init_ts != undefined) {
			this.dispatchEvent(new EventTopicInitialized(topic.info));
		}

		// when peer mode is specified
		if (over_network) {
			const peer_topic = new TopicRegistered(
				name,
				peer_mode,
				type,
				init_data_or_declaration,
				init_ts,
				true,
			);

			this.m_topic_stream_endpoint.stream_send_message(
				new NetworkStreamMessage(
					name,
					NetworkStreamMessageType.Declare,
					peer_topic.network_serialize_declare(),
				),
			);

			if (init_ts != undefined) {
				this.m_topic_stream_endpoint.stream_send_message(
					new NetworkStreamMessage(
						name,
						NetworkStreamMessageType.Update,
						topic.network_serialize_update(),
					),
				);
			}
		}

		// return new TopicRW if mode if RW or RWM
		if (
			mode === TopicOpenMode.ReadWrite ||
			mode === TopicOpenMode.ReadWriteMany
		) {
			if (mode === TopicOpenMode.ReadWrite) topic.write_instances += 1;

			return new TopicRW<D>(
				name,
				init_data_or_declaration,
				init_ts ?? Temporal.Instant.fromEpochMilliseconds(0),
				this.get_topic_data_setter(topic),
			);
		}
	}

	/**
	 * Get all topics
	 *
	 * @returns Get a Map of topic name to TopicInfos
	 */
	public get_all_topics(): Map<string, TopicInfo> {
		return this.m_topic_infos;
	}

	/** Read-only remote schemas and samples. Historical schemas preserve graph history. */
	public get_remote_read_topics(): readonly RemoteTopicState[] {
		const active = Array.from(this.m_topic_registry.values())
			.filter(
				(topic) => topic.is_remote && topic.info.mode === TopicOpenMode.Read,
			)
			.map((topic) => ({ info: topic.info, sample: topic.remote_sample }));
		const disconnected = Array.from(this.m_disconnected_topics.values())
			.filter((info) => info.mode === TopicOpenMode.Read)
			.map((info): RemoteTopicState => ({
				info,
				sample: undefined,
				disconnected: true,
			}));
		return [...active, ...disconnected];
	}

	/** A remote declaration and its accepted sample, never a local write handle. */
	public get_remote_topic(name: string): RemoteTopicState | undefined {
		const topic = this.m_topic_registry.get(name);
		if (topic?.is_remote)
			return { info: topic.info, sample: topic.remote_sample };
		const info = this.m_disconnected_topics.get(name);
		return info ? { info, sample: undefined, disconnected: true } : undefined;
	}

	/** Retire remote handles on transport loss. New samples require a new declaration. */
	public clear_remote_samples(): void {
		for (const [name, topic] of this.m_topic_registry) {
			if (!topic.is_remote) continue;
			this.m_disconnected_topics.set(name, topic.info);
			this.m_topic_registry.delete(name);
			this.m_topic_infos.delete(name);
		}
		// All consumers observe the invalidated registry before either notification.
		this.dispatchEvent(new Event(REMOTE_STREAM_DISCONNECTED));
		this.dispatchEvent(new Event(REMOTE_TOPIC_CHANGED));
	}

	/** Submit a current remote writable topic without optimistic local updates.
	 * The backend echo/report remains the source of received values.
	 */
	public async send_remote_update(name: string, data: Any): Promise<void> {
		const topic = this.m_topic_registry.get(name);
		if (
			!topic?.is_remote ||
			!topic.remote_sample ||
			topic.info.mode === TopicOpenMode.Read
		) {
			throw new Error(`Remote writable topic ${name} is unavailable`);
		}
		const update = data.network_serialize_update();
		// Validate against a fresh declaration so validation never mutates a report.
		const declaration = network_deserialize_any_declare(
			topic.info.type,
			topic.info.declaration.network_serialize_declare(),
		);
		if (declaration.isErr())
			throw new Error(`Invalid declaration for ${name}: ${declaration.error}`);
		const validation = declaration.value.network_deserialize_update(update);
		if (validation.isErr())
			throw new Error(`Invalid update for ${name}: ${validation.error}`);
		await this.m_topic_stream_endpoint.send_message_checked(
			new NetworkStreamMessage(
				name,
				NetworkStreamMessageType.Update,
				zod_encode(Topic_us, { data: update, ts: Temporal.Now.instant() }),
			),
		);
	}

	// create a callback that sets a topic's data
	/** Returns topic data setter. */
	private get_topic_data_setter(topic: TopicRegistered) {
		return (data: Any, ts: Temporal.Instant) => {
			if (
				topic.is_remote &&
				this.m_topic_registry.get(topic.info.name) !== topic
			) {
				throw new Error(`Remote topic ${topic.info.name} is no longer current`);
			}
			const is_uninitialized = topic.last_data_ts == undefined;
			topic.update(data, ts);
			if (is_uninitialized)
				this.dispatchEvent(new EventTopicInitialized(topic.info));

			if (topic.is_local) return;

			this.m_topic_stream_endpoint.stream_send_message(
				new NetworkStreamMessage(
					topic.info.name,
					NetworkStreamMessageType.Update,
					topic.network_serialize_update(),
				),
			);
		};
	}

	// called when adding a new topic to the registry
	/** Handles declare new topic. */
	private declare_new_topic(entry: TopicRegistered) {
		const existing = this.m_topic_registry.get(entry.info.name);
		// A locally initialized peer topic is also echoed back by the server.
		// Keep its writer and local topic handles; subsequent network updates are
		// applied to this entry by the normal update path.
		if (
			existing &&
			!existing.is_local &&
			!existing.is_remote &&
			entry.is_remote
		) {
			if (existing.info.type !== entry.info.type) {
				console.error(
					`Conflicting network declaration for local topic ${entry.info.name}`,
				);
			}
			return;
		}
		const replacedRemote = existing?.is_remote;
		const replacedDisconnected = this.m_disconnected_topics.delete(
			entry.info.name,
		);
		this.m_topic_infos.set(entry.info.name, entry.info);
		this.m_topic_registry.set(entry.info.name, entry);

		this.dispatchEvent(new EventTopicDeclared(entry.info));
		if (entry.is_remote || replacedRemote || replacedDisconnected)
			this.dispatchEvent(new Event(REMOTE_TOPIC_CHANGED));
	}
}

/**
 * Errors generated by GlobalDataTable
 */
export const Errors = {
	/** Topic does not exist */
	ErrNotFound: "Topic Not Found",
	/** Trying to open a read topic as write */
	ErrNotAllowed: "Topic is Read Only",
	/** A readable topic don't have data yet */
	ErrNoDataYet: "Topic don't have data for read yet",
	/** Too many writers open */
	ErrTooManyOpen: "Topic Too many writers open",
} as const;
export type Errors_t = (typeof Errors)[keyof typeof Errors];

/**
 * Event sent when a new topic is declared
 *
 * Usage:
 *
 * ```
 * EventTopicDeclared.add_listener_to(GDT, (e: EventTopicDeclared) => {
 * 		if (e.m_info.name !== "helloworld") return;
 *
 * 		console.log("New topic declared!");
 * 		// do something with the new topic
 * 		// such as initializing some DOM element
 * });
 * ```
 *
 */
export class EventTopicDeclared extends Event {
	public static readonly TYPE: string = "RiverDash:GDTEventTopicDeclared";

	/**
	 * The new topic info
	 */
	declare public m_info: TopicInfo;

	/**
	 * Create a new {@link EventTopicDeclared}
	 *
	 * @param info the new topic info
	 */
	public constructor(info: TopicInfo) {
		super(EventTopicDeclared.TYPE);
		this.m_info = info;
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

/**
 * Event sent when a new topic is initialized
 *
 * Usage:
 *
 * ```
 * EventTopicInitialized.add_listener_to(GDT, (e: EventTopicInitialized) => {
 * 		if (e.m_info.name !== "helloworld") return;
 *
 * 		console.log("New topic initialized!");
 *
 * 		let topic = GDT.get_topic("helloworld", TopicOpenMode_t.Read);
 * 		// do something with the new topic
 *
 * });
 * ```
 *
 */
export class EventTopicInitialized extends Event {
	public static readonly TYPE: string = "RiverDash:GDTEventTopicInitialized";

	/**
	 * The initialized topic info
	 */
	declare public m_info: TopicInfo;

	/**
	 * Create a new {@link EventTopicInitialized}
	 *
	 * @param info the new topic info
	 */
	public constructor(info: TopicInfo) {
		super(EventTopicInitialized.TYPE);
		this.m_info = info;
	}

	/**
	 * Add an event listener for this type of event to an event target.
	 * @param target EventTarget
	 * @param event_callback event callback
	 *
	 * @returns Function to call to cancel this event
	 */
	public static add_listener_to(
		target: EventTarget,
		event_callback: (event: EventTopicInitialized) => void | Promise<void>,
	): () => void {
		target.addEventListener(
			EventTopicInitialized.TYPE,
			event_callback as (e: Event) => void,
		);

		return () => {
			target.removeEventListener(
				this.TYPE,
				event_callback as (e: Event) => void,
			);
		};
	}
}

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

/** Replace the global transport, preserving local topics only. */
export function setGlobalTransport(transport: Transport): void {
	GDT.replace_transport(transport);
}
