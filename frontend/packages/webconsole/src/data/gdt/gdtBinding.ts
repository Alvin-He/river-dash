import type { Topic } from "@river-dash/global-data-source/topic/topic";

export interface GdtTopicBinding {
	topic_alias: string;
	unit: string;
	topic: Topic | undefined;
}

/** Validate a persisted topic selection; live Topic handles are re-resolved by the editor. */
export function parseGdtTopicBinding(value: unknown): GdtTopicBinding | undefined {
	if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
	const item = value as Record<string, unknown>;
	if (typeof item.topic_alias !== "string" || !item.topic_alias.trim()) return undefined;
	return {
		topic_alias: item.topic_alias.trim().slice(0, 512),
		unit: typeof item.unit === "string" ? item.unit.slice(0, 24) : "",
		topic: undefined,
	};
}

/** Stable graph channel identifier for a whole-topic binding. */
export function gdtChannelIdForBinding(binding: GdtTopicBinding): string {
	return `gdt/${binding.topic_alias}`;
}
