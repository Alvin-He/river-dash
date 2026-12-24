import "temporal-polyfill/global";
import type { Any } from "../types/typed_data.ts";
import { Temporal } from "temporal-polyfill";
import type { Result } from "neverthrow";
import type { Alias } from "./alias.ts";

export type TopicUpdater = (
	topic: Topic,
	ts: Temporal.Instant,
) => Result<void, string>;

/**
 * A topic that represents some data
 */
export class Topic extends EventTarget {
	private m_alias: Alias;
	private m_reference: Any;
	private m_lut: Temporal.Instant | undefined;
	private m_delta: Temporal.Duration;
	private m_has_new_data: boolean;

	private m_awaiting_promises = new Array<() => void>();
	private m_root_updater: TopicUpdater;

	/**
	 * Constructs a topic
	 *
	 * @param alias - The topic's name
	 * @param root_updater - Callback to notify root store that the topic's underlying data has been updated
	 * @param data_ref - Optionally provide the data
	 * @param lut - Optionally provide the last updated time
	 */
	public constructor(
		alias: Alias,
		root_updater: TopicUpdater,
		data_ref: Any,
		lut?: Temporal.Instant,
	) {
		super();

		this.m_alias = alias;
		this.m_root_updater = root_updater;
		this.m_reference = data_ref;
		this.m_lut = lut;
		this.m_delta = new Temporal.Duration(0);
		this.m_has_new_data = true;
	}

	/**
	 * Gets the alias of this topic
	 *
	 * @returns the alias
	 */
	public get_alias(): Alias {
		return this.m_alias;
	}

	/**
	 * Add an intercepting function that may modify the updating topic or cancel update
	 *
	 * @param interceptor the intercepting function, processing will stop if it returns err
	 */
	public add_update_interceptor(interceptor: TopicUpdater) {
		const old_root_updater = this.m_root_updater;
		this.m_root_updater = (topic, ts) =>
			interceptor(topic, ts).andThen(() => old_root_updater(topic, ts));
	}

	/**
	 * Returns weather or not this topic has new data.
	 */
	public has_data(): boolean {
		return this.m_has_new_data;
	}

	/**
	 * Gets a reference to the latest data from this Topic.
	 *
	 * Note: **Please use either {@link notify()} or {@link notify_ts()}** to
	 *  update the registry after updating the data contained within the
	 *  data container. Otherwise they will not be reflected to remote hosts,
	 *  nor will other handles under the same root topic be notified that a
	 *  change has occurred.
	 *
	 * @returns data
	 *
	 * Get staleness using {@link get_last_update_time}.
	 */
	public get_data_reference(): Any {
		this.m_has_new_data = false;
		return this.m_reference;
	}

	/**
	 * Replaces the underlying data of this topic
	 *
	 * You probably should be using {@link get_data_reference()} and the set/modify methods on the
	 * actual data type rather than replacing the underlying data. This is really intended for the
	 * GDT to update the reference of a topic as an optimization.
	 *
	 * This function is designed to allow replacing the data that a Topic references.
	 *
	 * @param data the new underlying data
	 * @package
	 */
	public replace_data(data: Any) {
		this.m_reference = data;
	}

	/**
	 * Async version of {@link get_data_reference()}. Returns a Promise that blocks
	 *  until new data is available.
	 *
	 * @warning **This MAY block indefinitely if topic is not being updated.**
	 */
	public async get_new_data(): Promise<Any | undefined> {
		return new Promise<Any | undefined>((resolve, _) => {
			this.m_awaiting_promises.push(() => {
				resolve(this.m_reference);
			});
		});
	}

	/**
	 * Gets the last updated time of this Topic. If this time does not exist then the topic's
	 * underlying data may not be initialized.
	 *
	 * @warning **This time is based on the publisher's time reference point. DO NOT compare
	 *  this against the system time or another instant if they are not from the same time
	 *  reference.**
	 */
	public get_last_update_time(): Temporal.Instant | undefined {
		return this.m_lut;
	}

	/** Returns time since last update. */
	public get_time_since_last_update(): Temporal.Duration {
		return this.m_delta;
	}

	/**
	 * Notify all other topics that the underlying data has been changed.
	 *
	 * This function notifies the root topic that it has been updated
	 */
	public notify(): Result<void, string> {
		return this.notify_ts(Temporal.Now.instant());
	}

	/**
	 * Notify all other topics that the underlying data has been changed at a specific time stamp
	 *
	 * This function notifies the root topic that it has been updated. It will not notify anyone,
	 * 	including this Topic's event listeners, if the notification propagation gets stopped.
	 */
	public notify_ts(ts: Temporal.Instant): Result<void, string> {
		const status = this.m_root_updater(this, ts);

		if (status.isOk()) this.notify_updated(ts);

		return status;
	}

	/**
	 * Notify this topic that it's underlying data / root topic data tree have been updated
	 *
	 * You would probably want to use either {@link notify()} or {@link notify_ts()} as this
	 * function only notifies this topic
	 */
	public notify_updated(ts: Temporal.Instant): void {
		if (this.m_lut) this.m_delta = this.m_lut.until(ts);
		this.m_lut = ts;
		this.m_has_new_data = true;

		// dispatch all events
		this.dispatchEvent(new EventTopicUpdate(this, this.m_delta));
		// resolve all awaiting promises
		for (const p of this.m_awaiting_promises) {
			p();
		}
		this.m_awaiting_promises.length = 0;
	}
}

/**
 * A Topic Update Event. This event is emitted when a topic is updated.
 */
export class EventTopicUpdate extends Event {
	public static readonly TYPE: string = "RiverDash:TopicUpdateEvent";

	/**
	 * The topic that was updated.
	 */
	declare public m_topic: Topic;
	/**
	 * The amount of time since last update.
	 */
	declare public m_delta: Temporal.Duration;

	/**
	 * Creates a new TopicUpdateEvent
	 * @param topic The topic that was updated
	 * @param delta The time since last update
	 */
	public constructor(topic: Topic, delta: Temporal.Duration) {
		super(EventTopicUpdate.TYPE);

		this.m_topic = topic;
		this.m_delta = delta;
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
		event_callback: (event: EventTopicUpdate) => void | Promise<void>,
	): () => void {
		target.addEventListener(
			EventTopicUpdate.TYPE,
			event_callback as (e: Event) => void,
		);

		return () =>
			target.removeEventListener(
				EventTopicUpdate.TYPE,
				event_callback as (e: Event) => void,
			);
	}
}
