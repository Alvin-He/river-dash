import type { RemoteTopicState } from "@river-dash/global-data-source";
import { CHANNEL_VALUE_KIND } from "../telemetry/types";
import {
	ADT,
	Enum,
	Group,
	Message,
	NumberBigInteger,
	NumberDecimal,
	NumberNorInteger,
	type Any,
} from "@river-dash/global-data-source/types";

export type ChannelValue =
	| {
			readonly kind: typeof CHANNEL_VALUE_KIND.Number;
			readonly value: number | undefined;
	  }
	| {
			readonly kind: typeof CHANNEL_VALUE_KIND.Text;
			readonly value: string | undefined;
	  };
export type GdtField = ChannelValue & { readonly id: string };

// JSON Pointer-style escaping keeps a topic containing '/' distinct from a
// nested field. Reserved escapes distinguish duplicate siblings and ADT paths.
/** Escape segment. */
function escapeSegment(name: string): string {
	return name.replace(/~/g, "~0").replace(/\//g, "~1");
}

/** Handles property. */
function property(data: unknown, name: string): unknown {
	return typeof data === "object" && data !== null && Object.hasOwn(data, name)
		? (data as Record<string, unknown>)[name]
		: undefined;
}

/** Handles finite. */
function finite(value: unknown): number | undefined {
	return typeof value === "number" && Number.isFinite(value)
		? value
		: undefined;
}

/** Handles flatten. */
function flatten(declaration: Any, data: unknown, id: string): GdtField[] {
	if (declaration instanceof Group) {
		const counts = new Map<string, number>();
		for (const field of declaration)
			counts.set(field.name, (counts.get(field.name) ?? 0) + 1);
		return Array.from(declaration).flatMap((field, index) => {
			const suffix = counts.get(field.name) === 1 ? "" : `~2${index}`;
			return flatten(
				field.value,
				Array.isArray(data) ? data[index] : undefined,
				`${id}/${escapeSegment(field.name)}${suffix}`,
			);
		});
	}
	if (declaration instanceof ADT) {
		const discriminant = property(data, "variant");
		const active =
			typeof discriminant === "number"
				? declaration.get_variant(discriminant)
				: undefined;
		return [
			{ id: `${id}/~3`, kind: CHANNEL_VALUE_KIND.Text, value: active?.name },
			...declaration
				.get_variants()
				.flatMap((variant) =>
					flatten(
						variant.value,
						active === variant ? property(data, "value") : undefined,
						`${id}/${escapeSegment(variant.name)}~4${variant.discriminant}`,
					),
				),
		];
	}
	if (declaration instanceof Enum) {
		const variant = property(data, "variant");
		return [
			{
				id,
				kind: CHANNEL_VALUE_KIND.Text,
				value:
					typeof variant === "number"
						? declaration.get_variant(variant)?.name
						: undefined,
			},
		];
	}
	if (declaration instanceof Message) {
		const value = property(data, "str");
		return [
			{
				id,
				kind: CHANNEL_VALUE_KIND.Text,
				value: typeof value === "string" ? value : undefined,
			},
		];
	}
	if (declaration instanceof NumberBigInteger) {
		// Keep all 64-bit integers exact; do not change channel kind as values grow.
		const value = property(data, "big");
		return [
			{
				id,
				kind: CHANNEL_VALUE_KIND.Text,
				value: typeof value === "string" ? BigInt(value).toString() : undefined,
			},
		];
	}
	if (
		declaration instanceof NumberDecimal ||
		declaration instanceof NumberNorInteger
	) {
		return [
			{
				id,
				kind: CHANNEL_VALUE_KIND.Number,
				value: finite(
					property(
						data,
						declaration instanceof NumberDecimal ? "decimal" : "int",
					),
				),
			},
		];
	}
	return [];
}

/** Declarations describe layout only. Never read their filler values. */
export function flattenGdtTopic(topic: RemoteTopicState): GdtField[] {
	return flatten(
		topic.info.declaration,
		topic.sample?.data,
		`gdt/${escapeSegment(topic.info.name)}`,
	);
}
