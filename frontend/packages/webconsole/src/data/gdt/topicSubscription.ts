import { EventTopicUpdate, type Topic } from "@river-dash/global-data-source/topic/topic";
import type { GlobalDataTable } from "@river-dash/global-data-source";
import type { Transport } from "@river-dash/global-data-source/network_stream";
import { Alias } from "@river-dash/global-data-source/topic/alias";
import type { GdtTopicBinding } from "./gdtBinding";

/** Resolve a saved binding's alias directly against the selected provider table. */
export function resolveBoundTopic(
	table: GlobalDataTable<Transport>,
	binding: GdtTopicBinding,
): Topic | undefined {
	if (binding.topic) return binding.topic;
	const alias = Alias.from_uri(binding.topic_alias);
	if (alias.isErr()) return undefined;
	const resolved = table.resolve_alias(alias.value);
	return resolved.isOk() ? resolved.value : undefined;
}

/** Subscribe directly to updates from one already-resolved GDT topic. */
export function subscribeTopic(topic: Topic, listener: () => void): () => void {
	topic.addEventListener(EventTopicUpdate.TYPE, listener);
	return () => topic.removeEventListener(EventTopicUpdate.TYPE, listener);
}
