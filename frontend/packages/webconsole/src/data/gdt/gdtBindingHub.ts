import { GDT, type GlobalDataTable } from "@river-dash/global-data-source";
import type { Transport } from "@river-dash/global-data-source/network_stream";
import { EventTopicUpdate } from "@river-dash/global-data-source/topic/topic";
import type { Any } from "@river-dash/global-data-source/types/types";
import type { Temporal } from "temporal-polyfill";
import {
	createGdtBindingBatch,
	type GdtBindingBatch,
	type GdtBindingValueResult,
	type GdtTopicBinding,
} from "./gdtBinding";

export type GdtTopicState =
	| {
			readonly status: "ready";
			readonly data: Any;
			readonly timestamp: Temporal.Instant;
	  }
	| { readonly status: "unavailable" };

type TopicListener = (state: GdtTopicState, receivedAtMs?: number) => void;
type BindingListener = (
	state: GdtTopicState,
	result?: GdtBindingValueResult,
	receivedAtMs?: number,
) => void;

type Subscriber =
	| { readonly kind: "topic"; readonly listener: TopicListener }
	| {
			readonly kind: "binding";
			readonly binding: GdtTopicBinding;
			readonly listener: BindingListener;
	  };

interface TopicEntry {
	readonly subscribers: Map<number, Subscriber>;
	latestState?: GdtTopicState;
	latestReceivedAtMs?: number;
	latestBindingBatch?: GdtBindingBatch;
	stop?: () => void;
	poll?: ReturnType<typeof globalThis.setInterval>;
}

export interface GdtBindingHub {
	subscribeTopic(topicName: string, listener: TopicListener): () => void;
	subscribeBinding(
		binding: GdtTopicBinding,
		listener: BindingListener,
	): () => void;
}

/** Shares v2 Topic handles and propagates their native update notifications. */
export function createGdtBindingHub(
	table: GlobalDataTable<Transport>,
): GdtBindingHub {
	const topics = new Map<string, TopicEntry>();
	let nextSubscriberId = 0;

	function publish(entry: TopicEntry, state: GdtTopicState): void {
		const previous = entry.latestState;
		if (
			(previous?.status === "unavailable" && state.status === "unavailable") ||
			(previous?.status === "ready" &&
				state.status === "ready" &&
				previous.timestamp.equals(state.timestamp))
		)
			return;
		const receivedAtMs = state.status === "ready" ? Date.now() : undefined;
		entry.latestState = state;
		entry.latestReceivedAtMs = receivedAtMs;
		entry.latestBindingBatch = undefined;
		const subscribers = [...entry.subscribers.values()];
		const bindingSubscribers = subscribers.filter(
			(subscriber): subscriber is Extract<Subscriber, { kind: "binding" }> =>
				subscriber.kind === "binding",
		);
		const batch =
			state.status === "ready" && bindingSubscribers.length > 0
				? (entry.latestBindingBatch = createGdtBindingBatch(
						state.data,
						state.data,
					))
				: undefined;
		const results = batch
			? batch.resolve(bindingSubscribers.map(({ binding }) => binding))
			: [];
		let bindingIndex = 0;
		for (const subscriber of subscribers) {
			if (subscriber.kind === "topic") subscriber.listener(state, receivedAtMs);
			else subscriber.listener(state, results[bindingIndex++], receivedAtMs);
		}
	}

	function replay(entry: TopicEntry, subscriber: Subscriber): void {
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
			entry.latestBindingBatch ??
			(entry.latestBindingBatch = createGdtBindingBatch(
				state.data,
				state.data,
			));
		subscriber.listener(
			state,
			batch.resolve([subscriber.binding])[0],
			entry.latestReceivedAtMs,
		);
	}

	function start(topicName: string, entry: TopicEntry): void {
		if (entry.stop) return;
		const result = table.get_topic(topicName);
		if (result.isErr()) {
			publish(entry, { status: "unavailable" });
			entry.poll ??= globalThis.setInterval(() => start(topicName, entry), 250);
			return;
		}
		if (entry.poll !== undefined) globalThis.clearInterval(entry.poll);
		entry.poll = undefined;
		const topic = result.value;
		const refresh = () => {
			const timestamp = topic.get_last_update_time();
			publish(
				entry,
				timestamp
					? { status: "ready", data: topic.get_data_reference(), timestamp }
					: { status: "unavailable" },
			);
		};
		const onUpdate = () => refresh();
		topic.addEventListener(EventTopicUpdate.TYPE, onUpdate);
		entry.stop = () =>
			topic.removeEventListener(EventTopicUpdate.TYPE, onUpdate);
		refresh();
	}

	function subscribe(topicName: string, subscriber: Subscriber): () => void {
		let entry = topics.get(topicName);
		if (!entry) {
			entry = { subscribers: new Map() };
			topics.set(topicName, entry);
		}
		const subscriberId = nextSubscriberId++;
		entry.subscribers.set(subscriberId, subscriber);
		if (entry.latestState) replay(entry, subscriber);
		else if (entry.subscribers.size === 1) start(topicName, entry);

		let active = true;
		return () => {
			if (!active) return;
			active = false;
			entry?.subscribers.delete(subscriberId);
			if (entry?.subscribers.size === 0) {
				entry.stop?.();
				if (entry.poll !== undefined) globalThis.clearInterval(entry.poll);
				topics.delete(topicName);
			}
		};
	}

	return {
		subscribeTopic: (topicName, listener) =>
			subscribe(topicName, { kind: "topic", listener }),
		subscribeBinding: (binding, listener) =>
			subscribe(binding.topicName, { kind: "binding", binding, listener }),
	};
}

const tableHubs = new WeakMap<GlobalDataTable<Transport>, GdtBindingHub>();

/** Returns the shared native-topic subscription registry for a GDT instance. */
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
