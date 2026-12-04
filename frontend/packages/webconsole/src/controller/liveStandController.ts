import {
	GDT,
	REMOTE_TOPIC_CHANGED,
	type RemoteTopicSample,
	type RemoteTopicState,
} from "@river-dash/global-data-source";
import { Enum, Group } from "@river-dash/global-data-source/types";
import { createConnectionReader } from "../data/standConnectionTopics";

export interface StandReportBindings {
	readonly valveStates: string;
	readonly classification: string;
	readonly streamAlive: string;
	readonly ambiguousValveLabels?: readonly string[];
}

export interface LiveValveReport {
	readonly id: number;
	readonly label: string;
	readonly state: string | null;
	readonly ambiguous: boolean;
}

export interface LiveStandSnapshot {
	readonly classification: string | null;
	readonly valves: readonly LiveValveReport[];
}

interface StandReportReader {
	read(name: string): RemoteTopicState | undefined;
	subscribe(refresh: () => void): () => void;
}

function enumLabel(declaration: Enum, data: unknown): string | null {
	if (typeof data !== "object" || data === null || !("variant" in data) ||
		typeof data.variant !== "number") return null;
	return declaration.get_variant(data.variant)?.name ?? null;
}

function readValveReports(
	topic: RemoteTopicState | undefined,
	ambiguousLabels: readonly string[],
): LiveValveReport[] {
	if (topic?.info.mode !== "R" || topic.info.type !== "Record" ||
		!(topic.info.declaration instanceof Group)) return [];

	const fields = topic.info.declaration;
	const counts = new Map<string, number>();
	for (const field of fields) {
		counts.set(field.name, (counts.get(field.name) ?? 0) + 1);
	}
	const data = topic.sample?.data;
	return Array.from(fields).flatMap((field, index) => {
		if (!(field.value instanceof Enum)) return [];
		const ambiguous = (counts.get(field.name) ?? 0) > 1 || ambiguousLabels.includes(field.name);
		return [{
			id: index,
			label: field.name,
			state: ambiguous ? null : enumLabel(field.value, Array.isArray(data) ? data[index] : undefined),
			ambiguous,
		}];
	});
}

function readClassification(topic: RemoteTopicState | undefined): string | null {
	if (topic?.info.mode !== "R" || topic.info.type !== "Enum" ||
		!(topic.info.declaration instanceof Enum)) return null;
	return enumLabel(topic.info.declaration, topic.sample?.data);
}

function sameSnapshot(a: LiveStandSnapshot, b: LiveStandSnapshot): boolean {
	return a.classification === b.classification && a.valves.length === b.valves.length &&
		a.valves.every((valve, index) => {
			const other = b.valves[index];
			return valve.id === other.id && valve.label === other.label &&
				valve.state === other.state && valve.ambiguous === other.ambiguous;
		});
}

/** Read report schemas and samples through configured topic bindings. */
export function createLiveStandController(reader: StandReportReader, bindings: StandReportBindings) {
	let snapshot: LiveStandSnapshot = { classification: null, valves: [] };
	const latest = new Map<string, RemoteTopicState>();
	const invalidated = new Map<string, RemoteTopicSample>();
	const listeners = new Set<() => void>();
	const streamConnected = createConnectionReader(() => reader.read(bindings.streamAlive));

	function readReport(name: string, connected: boolean): RemoteTopicState | undefined {
		const topic = reader.read(name);
		if (!topic || topic.disconnected) {
			latest.delete(name);
			invalidated.delete(name);
			return undefined;
		}
		if (!connected) {
			latest.delete(name);
			if (topic.sample) invalidated.set(name, topic.sample);
			return { ...topic, sample: undefined };
		}
		if (!topic.sample || invalidated.get(name) === topic.sample) {
			latest.delete(name);
			return { ...topic, sample: undefined };
		}
		invalidated.delete(name);
		const previous = latest.get(name);
		if (previous?.sample && previous.info === topic.info &&
			BigInt(topic.sample.sourceTimestampNs) < BigInt(previous.sample.sourceTimestampNs)) {
			return previous;
		}
		latest.set(name, topic);
		return topic;
	}

	function refresh() {
		const connected = streamConnected() === true;
		const next: LiveStandSnapshot = {
			classification: readClassification(readReport(bindings.classification, connected)),
			valves: readValveReports(readReport(bindings.valveStates, connected), bindings.ambiguousValveLabels ?? []),
		};
		if (sameSnapshot(snapshot, next)) return;
		snapshot = next;
		for (const listener of listeners) listener();
	}

	const dispose = reader.subscribe(refresh);
	refresh();
	return {
		getSnapshot: () => snapshot,
		subscribe(listener: () => void) {
			listeners.add(listener);
			return () => { listeners.delete(listener); };
		},
		dispose,
	};
}

export type LiveStandController = ReturnType<typeof createLiveStandController>;

export function createGdtStandController(bindings: StandReportBindings): LiveStandController {
	return createLiveStandController({
		read: (name) => GDT.get_remote_topic(name),
		subscribe(refresh) {
			GDT.addEventListener(REMOTE_TOPIC_CHANGED, refresh);
			return () => GDT.removeEventListener(REMOTE_TOPIC_CHANGED, refresh);
		},
	}, bindings);
}
