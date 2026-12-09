import type { TopicInfo } from "@river-dash/global-data-source/global_data_table";
import { DataTypes } from "@river-dash/global-data-source/literals";
import {
	ADT,
	Enum,
	Group,
	F32,
	F64,
	I16,
	I32,
	I64,
	Message,
	NumberBigInteger,
	NumberDecimal,
	NumberNorInteger,
	Record as GdtRecord,
	U16,
	U32,
	U64,
	type Any,
} from "@river-dash/global-data-source/types";

/** JSON-safe description used when the backend has not declared a topic yet. */
export type GdtSchema =
	| { readonly kind: "number-sized" }
	| { readonly kind: "message" }
	| {
			readonly kind: "enum";
			readonly variants: readonly { readonly name: string; readonly discriminant: number }[];
		}
	| {
			readonly kind: "record";
			readonly fields: readonly { readonly name: string; readonly schema: GdtSchema }[];
		}
	| {
			readonly kind: "group";
			readonly fields: readonly { readonly name: string; readonly schema: GdtSchema }[];
		}
	| {
			readonly kind: "adt";
			readonly variants: readonly {
				readonly name: string;
				readonly discriminant: number;
				readonly schema: GdtSchema;
			}[];
		};

export type GdtPathSegment =
	| { readonly kind: "field"; readonly index: number }
	| { readonly kind: "variant"; readonly discriminant: number };

export interface GdtTopicBinding {
	readonly topicName: string;
	readonly fieldPath: readonly GdtPathSegment[];
	readonly manualSchema: GdtSchema;
	readonly unit: string;
}

export interface GdtSelectableField {
	readonly path: readonly GdtPathSegment[];
	readonly pathKey: string;
	readonly label: string;
	readonly kind: "number" | "text";
}

export interface GdtFieldValue extends GdtSelectableField {
	readonly value: number | string | undefined;
}

export function gdtPathKey(path: readonly GdtPathSegment[]): string {
	return JSON.stringify(path);
}

function escapeGdtName(name: string): string {
	return name.replace(/~/g, "~0").replace(/\//g, "~1");
}

/** Resolve a binding to the same stable channel ID used by the GDT flattener. */
export function gdtChannelIdForBinding(binding: GdtTopicBinding): string | undefined {
	let schema = binding.manualSchema;
	let id = `gdt/${escapeGdtName(binding.topicName)}`;
	for (const segment of binding.fieldPath) {
		if (segment.kind === "field" && (schema.kind === "group" || schema.kind === "record")) {
			const field = schema.fields[segment.index];
			if (!field) return undefined;
			const duplicateCount = schema.fields.filter((entry) => entry.name === field.name).length;
			const duplicateSuffix = duplicateCount > 1 ? `~2${segment.index}` : "";
			id += `/${escapeGdtName(field.name)}${duplicateSuffix}`;
			schema = field.schema;
			continue;
		}
		if (segment.kind === "variant" && schema.kind === "adt") {
			const variant = schema.variants.find((entry) => entry.discriminant === segment.discriminant);
			if (!variant) return undefined;
			id += `/${escapeGdtName(variant.name)}~4${variant.discriminant}`;
			schema = variant.schema;
			continue;
		}
		return undefined;
	}
	return id;
}

function isNumber(value: Any): value is F32 | F64 | I16 | I32 | I64 | U16 | U32 | U64 {
	const type = (value.constructor as { readonly TYPE?: string }).TYPE;
	return type === DataTypes.F32 || type === DataTypes.F64 ||
		type === DataTypes.I16 || type === DataTypes.I32 || type === DataTypes.I64 ||
		type === DataTypes.U16 || type === DataTypes.U32 || type === DataTypes.U64;
}

/** Convert a received declaration into its serializable schema counterpart. */
export function schemaFromDeclaration(declaration: Any): GdtSchema {
	if (isNumber(declaration)) return { kind: "number-sized" };
	if (declaration instanceof Message) return { kind: "message" };
	if (declaration instanceof Enum)
		return {
			kind: "enum",
			variants: declaration.get_variants().map(({ name, discriminant }) => ({ name, discriminant })),
		};
	if (declaration instanceof ADT)
		return {
			kind: "adt",
			variants: declaration.get_variants().map(({ name, discriminant, value }) => ({
				name,
				discriminant,
				schema: schemaFromDeclaration(value),
			})),
		};
	if (declaration instanceof GdtRecord || declaration instanceof Group)
		return {
			kind: declaration instanceof GdtRecord ? "record" : "group",
			fields: Array.from(declaration, ({ name, value }) => ({
				name,
				schema: schemaFromDeclaration(value),
			})),
		};
	return { kind: "message" };
}

/** List only fields whose declarations have one of the supported numeric GDT TYPEs. */
export function listNumericGdtFields(declaration: Any): readonly GdtSelectableField[] {
	const fields: GdtSelectableField[] = [];
	const visit = (
		value: Any,
		path: readonly GdtPathSegment[],
		label: string,
	): void => {
		if (isNumber(value)) {
			fields.push({ path, pathKey: gdtPathKey(path), label: label || "Value", kind: "number" });
			return;
		}
		if (value instanceof GdtRecord || value instanceof Group) {
			Array.from(value, ({ name, value: child }, index) => {
				visit(child, [...path, { kind: "field", index }], label ? `${label} / ${name}` : name);
			});
			return;
		}
		if (value instanceof ADT) {
			value.get_variants().forEach((variant) => {
				visit(
					variant.value,
					[...path, { kind: "variant", discriminant: variant.discriminant }],
					label ? `${label} / ${variant.name}` : variant.name,
				);
			});
		}
	};
	visit(declaration, [], "");
	return fields;
}

export function gdtSchemasMatch(expected: GdtSchema, actualDeclaration: Any): boolean {
	return JSON.stringify(parseGdtSchema(expected)) ===
		JSON.stringify(schemaFromDeclaration(actualDeclaration));
}

function appendSchemaFields(
	schema: GdtSchema,
	path: readonly GdtPathSegment[],
	label: string,
	fields: GdtSelectableField[],
): void {
	if (schema.kind === "number-sized" || schema.kind === "message" || schema.kind === "enum") {
		fields.push({
			path,
			pathKey: gdtPathKey(path),
			label: label || "Value",
			kind: schema.kind === "number-sized" ? "number" : "text",
		});
		return;
	}
	if (schema.kind === "record" || schema.kind === "group") {
		schema.fields.forEach((field, index) =>
			appendSchemaFields(
				field.schema,
				[...path, { kind: "field", index }],
				label ? `${label} / ${field.name}` : field.name,
				fields,
			),
		);
		return;
	}
	schema.variants.forEach((variant) =>
		appendSchemaFields(
			variant.schema,
			[...path, { kind: "variant", discriminant: variant.discriminant }],
			label ? `${label} / ${variant.name}` : variant.name,
			fields,
		),
	);
}

export function listSchemaFields(schema: GdtSchema): readonly GdtSelectableField[] {
	const fields: GdtSelectableField[] = [];
	appendSchemaFields(schema, [], "", fields);
	return fields;
}

function scalarValue(value: Any | undefined): number | string | undefined {
	if (value === undefined) return undefined;
	if (value instanceof NumberDecimal || value instanceof NumberNorInteger) {
		const number = value.get();
		return Number.isFinite(number) ? number : undefined;
	}
	if (value instanceof NumberBigInteger) {
		const big = value.get();
		const number = Number(big);
		return Number.isSafeInteger(number) ? number : big.toString();
	}
	if (value instanceof Message) return value.get();
	if (value instanceof Enum) return value.get_active()?.name;
	return undefined;
}

function flattenValue(
	declaration: Any,
	value: Any | undefined,
	path: readonly GdtPathSegment[],
	label: string,
	output: GdtFieldValue[],
): void {
	if (declaration instanceof ADT) {
		const active = value instanceof ADT ? value.get_active() : undefined;
		for (const variant of declaration.get_variants()) {
			const activeValue = active?.discriminant === variant.discriminant ? active.value : undefined;
			flattenValue(
				variant.value,
				activeValue,
				[...path, { kind: "variant", discriminant: variant.discriminant }],
				label ? `${label} / ${variant.name}` : variant.name,
				output,
			);
		}
		return;
	}
	if (declaration instanceof GdtRecord || declaration instanceof Group) {
		const actual = value instanceof Group ? value : undefined;
		Array.from(declaration).forEach((field, index) =>
			flattenValue(
				field.value,
				actual?.[index]?.value,
				[...path, { kind: "field", index }],
				label ? `${label} / ${field.name}` : field.name,
				output,
			),
		);
		return;
	}
	const schema = schemaFromDeclaration(declaration);
	if (schema.kind !== "number-sized" && schema.kind !== "message" && schema.kind !== "enum") return;
	output.push({
		path,
		pathKey: gdtPathKey(path),
		label: label || "Value",
		kind: schema.kind === "number-sized" ? "number" : "text",
		value: value ? scalarValue(value) : undefined,
	});
}

/** Read all scalar leaves using declaration structure and the current GDT value. */
export function flattenGdtTopicValue(
	info: TopicInfo,
	value: Any,
): readonly GdtFieldValue[] {
	const fields: GdtFieldValue[] = [];
	flattenValue(info.declaration, value, [], "", fields);
	return fields;
}

export function getGdtFieldValue(
	info: TopicInfo,
	value: Any,
	path: readonly GdtPathSegment[],
): GdtFieldValue | undefined {
	const key = gdtPathKey(path);
	return flattenGdtTopicValue(info, value).find((field) => field.pathKey === key);
}

/** Normalize user-edited schemas before saving them as JSON. */
export function parseGdtSchema(value: unknown, depth = 0): GdtSchema {
	if (depth > 12 || !value || typeof value !== "object" || Array.isArray(value))
		return { kind: "number-sized" };
	const record = value as Record<string, unknown>;
	if (record.kind === "message") return { kind: "message" };
	if (record.kind === "enum") {
		const variants = Array.isArray(record.variants)
			? record.variants.flatMap((item, index) => {
					if (!item || typeof item !== "object") return [];
					const entry = item as Record<string, unknown>;
					if (typeof entry.name !== "string" || !entry.name.trim()) return [];
					return [{ name: entry.name.slice(0, 100), discriminant: Number.isSafeInteger(entry.discriminant) ? Number(entry.discriminant) : index }];
				}).slice(0, 128)
			: [];
		return { kind: "enum", variants };
	}
	if (record.kind === "record" || record.kind === "group") {
		const fields = Array.isArray(record.fields)
			? record.fields.flatMap((item) => {
					if (!item || typeof item !== "object") return [];
					const entry = item as Record<string, unknown>;
					if (typeof entry.name !== "string" || !entry.name.trim()) return [];
					return [{ name: entry.name.slice(0, 100), schema: parseGdtSchema(entry.schema, depth + 1) }];
				}).slice(0, 128)
			: [];
		return { kind: record.kind, fields };
	}
	if (record.kind === "adt") {
		const variants = Array.isArray(record.variants)
			? record.variants.flatMap((item, index) => {
					if (!item || typeof item !== "object") return [];
					const entry = item as Record<string, unknown>;
					if (typeof entry.name !== "string" || !entry.name.trim()) return [];
					return [{
						name: entry.name.slice(0, 100),
						discriminant: Number.isSafeInteger(entry.discriminant) ? Number(entry.discriminant) : index,
						schema: parseGdtSchema(entry.schema, depth + 1),
					}];
				}).slice(0, 128)
			: [];
		return { kind: "adt", variants };
	}
	return { kind: "number-sized" };
}

export function parseGdtTopicBinding(value: unknown): GdtTopicBinding | undefined {
	if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
	const entry = value as Record<string, unknown>;
	if (typeof entry.topicName !== "string") return undefined;
	const topicName = entry.topicName.trim();
	if (!topicName || topicName.length > 240 || [...topicName].some((character) => {
		const code = character.charCodeAt(0);
		return code <= 0x1f || code === 0x7f;
	})) return undefined;
	const fieldPath = Array.isArray(entry.fieldPath)
		? entry.fieldPath.flatMap((segment): GdtPathSegment[] => {
				if (!segment || typeof segment !== "object") return [];
				const part = segment as Record<string, unknown>;
				if (part.kind === "field" && Number.isSafeInteger(part.index) && Number(part.index) >= 0)
					return [{ kind: "field", index: Number(part.index) }];
				if (part.kind === "variant" && Number.isSafeInteger(part.discriminant))
					return [{ kind: "variant", discriminant: Number(part.discriminant) }];
				return [];
			}).slice(0, 24)
		: [];
	return {
		topicName,
		fieldPath,
		manualSchema: parseGdtSchema(entry.manualSchema),
		unit: typeof entry.unit === "string" ? entry.unit.slice(0, 24) : "",
	};
}
