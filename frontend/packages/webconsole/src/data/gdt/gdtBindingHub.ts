import { GDT, type GlobalDataTable } from "@river-dash/global-data-source";
import type { Transport } from "@river-dash/global-data-source/network_stream";
import {
	subscribeToGdtTopic,
	type GdtTopicState,
} from "@river-dash/global-data-source/topic_subscription";
import {
	createGdtBindingBatch,
	type GdtBindingBatch,
	type GdtBindingValueResult,
	type GdtTopicBinding,
} from "./gdtBinding";

type TopicListener = (state: GdtTopicState, receivedAtMs?: number) => void;
type BindingListener = (
	state: GdtTopicState,
	result?: GdtBindingValueResult,
	receivedAtMs?: number,
) => void;

type TopicSubscriber = {
	readonly kind: "topic";
	readonly listener: TopicListener;
};

type BindingSubscriber = {
	readonly kind: "binding";
	readonly binding: GdtTopicBinding;
	readonly listener: BindingListener;
};

type Subscriber = TopicSubscriber | BindingSubscriber;

interface TopicEntry {
	readonly subscribers: Map<number, Subscriber>;
	latestState?: GdtTopicState;
	latestReceivedAtMs?: number;
	latestBindingBatch?: GdtBindingBatch;
	stop?: () => void;
	starting: boolean;
	removeWhenStarted: boolean;
}

export interface GdtBindingHub {
	subscribeTopic(topicName: string, listener: TopicListener): () => void;
	subscribeBinding(
		binding: GdtTopicBinding,
		listener: BindingListener,
	): () => void;
}

type SubscribeGdtTopic = typeof subscribeToGdtTopic;

/** Creates a table-scoped, shared subscription registry for GDT topics. */
export function createGdtBindingHub(
	table: GlobalDataTable<Transport>,
	subscribeGdtTopic: SubscribeGdtTopic = subscribeToGdtTopic,
): GdtBindingHub {
	const topics = new Map<string, TopicEntry>();
	let nextSubscriberId = 0;

	/** Publishes one topic update, resolving all selected bindings in one pass. */
	function publish(entry: TopicEntry, state: GdtTopicState): void {
		const receivedAtMs = state.status === "ready" ? Date.now() : undefined;
		entry.latestState = state;
		entry.latestReceivedAtMs = receivedAtMs;
		entry.latestBindingBatch = undefined;
		const subscribers = [...entry.subscribers.entries()];
		const bindingSubscribers = subscribers.flatMap(([id, subscriber]) =>
			subscriber.kind === "binding" ? [{ id, subscriber }] : [],
		);
		const results =
			state.status === "ready" && bindingSubscribers.length > 0
				? (entry.latestBindingBatch = createGdtBindingBatch(
						state.info,
						state.data,
					)).resolve(
						bindingSubscribers.map(({ subscriber }) => subscriber.binding),
					)
				: [];
		const resultsBySubscriber = new Map(
			bindingSubscribers.map(({ id }, index) => [id, results[index]]),
		);

		for (const [id, subscriber] of subscribers) {
			if (subscriber.kind === "topic") subscriber.listener(state, receivedAtMs);
			else
				subscriber.listener(state, resultsBySubscriber.get(id), receivedAtMs);
		}
	}

	/** Replays the latest topic state to a subscriber joining an active topic. */
	function replayLatest(entry: TopicEntry, subscriber: Subscriber): void {
		const state = entry.latestState;
		if (!state) return;
		if (subscriber.kind === "topic") {
			subscriber.listener(state, entry.latestReceivedAtMs);
			return;
		}
		if (state.status !== "ready") {
			subscriber.listener(state);
			return;
		}
		const batch =
			entry.latestBindingBatch ?? createGdtBindingBatch(state.info, state.data);
		entry.latestBindingBatch = batch;
		const result = batch.resolve([subscriber.binding])[0];
		subscriber.listener(state, result, entry.latestReceivedAtMs);
	}

	/** Stops and forgets an unused topic entry. */
	function removeTopicIfUnused(topicName: string, entry: TopicEntry): void {
		if (entry.subscribers.size > 0) return;
		if (entry.starting) {
			entry.removeWhenStarted = true;
			return;
		}
		entry.stop?.();
		topics.delete(topicName);
	}

	/** Starts one underlying GDT lifecycle subscription for a topic. */
	function startTopic(topicName: string, entry: TopicEntry): void {
		if (entry.stop || entry.starting) return;
		entry.starting = true;
		entry.removeWhenStarted = false;
		let stop: (() => void) | undefined;
		try {
			stop = subscribeGdtTopic(
				topicName,
				(state) => publish(entry, state),
				table,
			);
		} catch (error) {
			entry.starting = false;
			if (entry.subscribers.size === 0) topics.delete(topicName);
			throw error;
		}
		entry.starting = false;
		if (entry.subscribers.size === 0 || entry.removeWhenStarted) {
			stop?.();
			topics.delete(topicName);
			return;
		}
		entry.stop = stop;
	}

	/** Registers one listener with the shared topic subscription. */
	function subscribe(topicName: string, subscriber: Subscriber): () => void {
		let entry = topics.get(topicName);
		const wasActive = entry !== undefined;
		if (!entry) {
			entry = {
				subscribers: new Map(),
				starting: false,
				removeWhenStarted: false,
			};
			topics.set(topicName, entry);
		}
		entry.removeWhenStarted = false;
		const subscriberId = nextSubscriberId++;
		entry.subscribers.set(subscriberId, subscriber);
		if (wasActive) replayLatest(entry, subscriber);
		startTopic(topicName, entry);

		let active = true;
		return () => {
			if (!active) return;
			active = false;
			entry?.subscribers.delete(subscriberId);
			if (entry) removeTopicIfUnused(topicName, entry);
		};
	}

	return {
		/** Shares topic discovery, readiness and disconnect notifications. */
		subscribeTopic(topicName, listener) {
			return subscribe(topicName, { kind: "topic", listener });
		},
		/** Shares topic updates and batches this binding with its peer selectors. */
		subscribeBinding(binding, listener) {
			return subscribe(binding.topicName, {
				kind: "binding",
				binding,
				listener,
			});
		},
	};
}

const tableHubs = new WeakMap<GlobalDataTable<Transport>, GdtBindingHub>();

/** Returns the application-shared hub for one GDT table. */
export function getGdtBindingHub(
	table: GlobalDataTable<Transport> = GDT,
): GdtBindingHub {
	let hub = tableHubs.get(table);
	if (!hub) {
		hub = createGdtBindingHub(table);
		tableHubs.set(table, hub);
	}
	return hub;
}
