import type { RemoteTopicState } from "@river-dash/global-data-source";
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
	| { readonly kind: "number"; readonly value: number | undefined }
	| { readonly kind: "text"; readonly value: string | undefined };
export type GdtField = ChannelValue & {
	readonly id: string;
	readonly ambiguousLabel?: boolean;
};

// JSON Pointer-style escaping keeps a topic containing '/' distinct from a
// nested field. Reserved escapes distinguish duplicate siblings and ADT paths.
function escapeSegment(name: string): string {
	return name.replace(/~/g, "~0").replace(/\//g, "~1");
}

function property(data: unknown, name: string): unknown {
	return typeof data === "object" && data !== null && Object.hasOwn(data, name)
		? (data as Record<string, unknown>)[name]
		: undefined;
}

function finite(value: unknown): number | undefined {
	return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function flatten(
	declaration: Any,
	data: unknown,
	id: string,
	ambiguousRootFields?: readonly string[],
): GdtField[] {
	if (declaration instanceof Group) {
		const counts = new Map<string, number>();
		for (const field of declaration)
			counts.set(field.name, (counts.get(field.name) ?? 0) + 1);
		return Array.from(declaration).flatMap((field, index) => {
			const duplicate = (counts.get(field.name) ?? 0) > 1;
			const suffix = duplicate ? `~2${index}` : "";
			const fields = flatten(
				field.value,
				Array.isArray(data) ? data[index] : undefined,
				`${id}/${escapeSegment(field.name)}${suffix}`,
			);
			// A configured report may have duplicate or known mislabeled fields.
			const ambiguous = ambiguousRootFields !== undefined &&
				(duplicate || ambiguousRootFields.includes(field.name));
			return ambiguous
				? fields.map(value => ({ ...value, ambiguousLabel: true }))
				: fields;
		});
	}
	if (declaration instanceof ADT) {
		const discriminant = property(data, "variant");
		const active =
			typeof discriminant === "number"
				? declaration.get_variant(discriminant)
				: undefined;
		return [
			{ id: `${id}/~3`, kind: "text", value: active?.name },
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
				kind: "text",
				value:
					typeof variant === "number"
						? declaration.get_variant(variant)?.name
						: undefined,
			},
		];
	}
	if (declaration instanceof Message) {
		const value = property(data, "str");
		return [{ id, kind: "text", value: typeof value === "string" ? value : undefined }];
	}
	if (declaration instanceof NumberBigInteger) {
		// Keep all 64-bit integers exact; do not change channel kind as values grow.
		const value = property(data, "big");
		return [
			{
				id,
				kind: "text",
				value: typeof value === "string" ? BigInt(value).toString() : undefined,
			},
		];
	}
	if (declaration instanceof NumberDecimal || declaration instanceof NumberNorInteger) {
		return [
			{
				id,
				kind: "number",
				value: finite(
					property(data, declaration instanceof NumberDecimal ? "decimal" : "int"),
				),
			},
		];
	}
	return [];
}

/** Declarations describe layout only. Never read their filler values. */
export function flattenGdtTopic(
	topic: RemoteTopicState,
	ambiguousRootFields?: readonly string[],
): GdtField[] {
	return flatten(
		topic.info.declaration,
		topic.sample?.data,
		`gdt/${escapeSegment(topic.info.name)}`,
		ambiguousRootFields,
	);
}
