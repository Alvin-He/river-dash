import {
	EventTopicDeclared,
	EventTopicInitialized,
	GDT,
	REMOTE_STREAM_DISCONNECTED,
	REMOTE_TOPIC_CHANGED,
	type GlobalDataTable,
	type TopicInfo,
} from "./global_data_table.ts";
import { EventTopicUpdate, type TopicRead } from "./topic.ts";
import { TopicOpenMode } from "./literals.ts";
import type { Any } from "./types/typed_data.ts";
import type { Transport } from "./network_stream.ts";
import type { Temporal } from "temporal-polyfill";

/** State of a named topic while it is being discovered and subscribed to. */
export type GdtTopicState =
	| { readonly status: "missing" }
	| { readonly status: "declared"; readonly info: TopicInfo }
	| {
			readonly status: "ready";
			readonly info: TopicInfo;
			readonly data: Any;
			readonly timestamp: Temporal.Instant;
	  }
	| { readonly status: "disconnected"; readonly info: TopicInfo };

/** Current GDT catalog, including local and remote declarations. */
export function getGdtTopicCatalog(
	table: GlobalDataTable<Transport> = GDT,
): readonly TopicInfo[] {
	return Array.from(table.get_all_topics().values());
}

/** Watch the catalog and receive an initial snapshot. */
export function subscribeToGdtTopicCatalog(
	onChange: (topics: readonly TopicInfo[]) => void,
	table: GlobalDataTable<Transport> = GDT,
): () => void {
	let active = true;
	/** Handles update. */
	const update = () => {
		if (active) onChange(getGdtTopicCatalog(table));
	};
	const removeDeclared = EventTopicDeclared.add_listener_to(table, update);
	table.addEventListener(REMOTE_STREAM_DISCONNECTED, update);
	update();
	return () => {
		if (!active) return;
		active = false;
		removeDeclared();
		table.removeEventListener(REMOTE_STREAM_DISCONNECTED, update);
	};
}

/** Subscribe to a topic by name, including topics that are declared later.
 *
 * This helper only manages GDT discovery and listener lifecycle. It does not
 * convert values or write to topics. Consumers should treat `data` as the
 * GDT-owned value and extract the fields they need from its declared type.
 */
export function subscribeToGdtTopic(
	name: string,
	onChange: (state: GdtTopicState) => void,
	table: GlobalDataTable<Transport> = GDT,
): () => void {
	let active = true;
	let activeInfo: TopicInfo | undefined;
	let activeTopic: TopicRead<Any> | undefined;
	let removeUpdateListener: (() => void) | undefined;
	let lastUnavailable: GdtTopicState | undefined;

	/** Handles emit. */
	function emit(state: GdtTopicState) {
		if (!active) return;
		if (state.status !== "ready") {
			if (
				lastUnavailable?.status === state.status &&
				("info" in state
					? "info" in lastUnavailable && lastUnavailable.info === state.info
					: true)
			)
				return;
			lastUnavailable = state;
		} else lastUnavailable = undefined;
		onChange(state);
	}

	/** Detach topic. */
	function detachTopic() {
		removeUpdateListener?.();
		removeUpdateListener = undefined;
		activeTopic = undefined;
		activeInfo = undefined;
	}

	/** Refreshes the current data. */
	function refresh() {
		if (!active) return;
		const remote = table.get_remote_topic(name);
		if (remote?.disconnected) {
			detachTopic();
			emit({ status: "disconnected", info: remote.info });
			return;
		}
		const info = table.get_all_topics().get(name);
		if (!info) {
			detachTopic();
			emit({ status: "missing" });
			return;
		}
		if (activeTopic && activeInfo === info) return;

		detachTopic();
		activeInfo = info;
		const result = table.get_topic(name, TopicOpenMode.Read);
		if (result.isErr()) {
			emit({ status: "declared", info });
			return;
		}

		const topic = result.value;
		activeTopic = topic;
		removeUpdateListener = EventTopicUpdate.add_listener_to(topic, (event) => {
			if (activeTopic !== topic || !active) return;
			emit({
				status: "ready",
				info,
				data: event.m_data,
				timestamp: topic.get_last_update_time(),
			});
		});
		emit({
			status: "ready",
			info,
			data: topic.read_data(),
			timestamp: topic.get_last_update_time(),
		});
	}

	/** Handles on declared. */
	/** Handles declared. */
	const onDeclared = (event: Event) => {
		if ((event as EventTopicDeclared).m_info.name === name) refresh();
	};
	/** Handles on initialized. */
	/** Handles initialized. */
	const onInitialized = (event: Event) => {
		if ((event as EventTopicInitialized).m_info.name === name) refresh();
	};
	/** Handles on remote change. */
	/** Handles remote change. */
	const onRemoteChange = () => refresh();
	/** Handles on disconnect. */
	/** Handles disconnect. */
	const onDisconnect = () => refresh();

	// Attach catalog listeners before reading the catalog to avoid a missed
	// declaration or initialization between the lookup and listener setup.
	const removeDeclared = EventTopicDeclared.add_listener_to(table, onDeclared);
	const removeInitialized = EventTopicInitialized.add_listener_to(
		table,
		onInitialized,
	);
	table.addEventListener(REMOTE_TOPIC_CHANGED, onRemoteChange);
	table.addEventListener(REMOTE_STREAM_DISCONNECTED, onDisconnect);
	refresh();

	return () => {
		if (!active) return;
		active = false;
		removeDeclared();
		removeInitialized();
		table.removeEventListener(REMOTE_TOPIC_CHANGED, onRemoteChange);
		table.removeEventListener(REMOTE_STREAM_DISCONNECTED, onDisconnect);
		detachTopic();
	};
}
