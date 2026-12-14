import type { TopicInfo } from "@river-dash/global-data-source/global_data_table";
import { DataTypes } from "@river-dash/global-data-source/literals";
import { GDT_FIELD_KIND, type NumericTextKind_t } from "./gdtFieldTypes";
import {
	GDT_PATH_SEGMENT_KIND,
	GDT_SCHEMA_KIND,
	GDT_VALUE_STATUS,
} from "../../config/gdtEnums";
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

const MAX_GDT_SCHEMA_DEPTH = 12;
const MAX_GDT_SCHEMA_NAME_LENGTH = 100;
const MAX_GDT_SCHEMA_ITEMS = 128;
const MAX_GDT_TOPIC_NAME_LENGTH = 240;
const MAX_GDT_BINDING_UNIT_LENGTH = 24;

/** JSON-safe description used when the backend has not declared a topic yet. */
export type GdtSchema =
	| { readonly kind: typeof GDT_SCHEMA_KIND.NumberSized }
	| { readonly kind: typeof GDT_SCHEMA_KIND.Message }
	| {
			readonly kind: typeof GDT_SCHEMA_KIND.Enum;
			readonly variants: readonly {
				readonly name: string;
				readonly discriminant: number;
			}[];
	  }
	| {
			readonly kind: typeof GDT_SCHEMA_KIND.Record;
			readonly fields: readonly {
				readonly name: string;
				readonly schema: GdtSchema;
			}[];
	  }
	| {
			readonly kind: typeof GDT_SCHEMA_KIND.Group;
			readonly fields: readonly {
				readonly name: string;
				readonly schema: GdtSchema;
			}[];
	  }
	| {
			readonly kind: typeof GDT_SCHEMA_KIND.Adt;
			readonly variants: readonly {
				readonly name: string;
				readonly discriminant: number;
				readonly schema: GdtSchema;
			}[];
	  };

export type GdtPathSegment =
	| {
			readonly kind: typeof GDT_PATH_SEGMENT_KIND.Field;
			readonly index: number;
	  }
	| {
			readonly kind: typeof GDT_PATH_SEGMENT_KIND.Variant;
			readonly discriminant: number;
	  };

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
	readonly kind: NumericTextKind_t;
}

export interface GdtFieldValue extends GdtSelectableField {
	readonly value: number | string | undefined;
}

export type GdtBindingValueResult =
	| {
			readonly status: typeof GDT_VALUE_STATUS.Ready;
			readonly field: GdtFieldValue & { readonly value: number | string };
	  }
	| { readonly status: typeof GDT_VALUE_STATUS.SchemaMismatch }
	| { readonly status: typeof GDT_VALUE_STATUS.Unavailable };

export interface GdtBindingBatch {
	resolve(
		bindings: readonly GdtTopicBinding[],
	): readonly GdtBindingValueResult[];
}

/** Handles gdt path key. */
export function gdtPathKey(path: readonly GdtPathSegment[]): string {
	return JSON.stringify(path);
}

/** Escape gdt name. */
function escapeGdtName(name: string): string {
	return name.replace(/~/g, "~0").replace(/\//g, "~1");
}

/** Resolve a binding to the same stable channel ID used by the GDT flattener. */
export function gdtChannelIdForBinding(
	binding: GdtTopicBinding,
): string | undefined {
	let schema = binding.manualSchema;
	let id = `gdt/${escapeGdtName(binding.topicName)}`;
	for (const segment of binding.fieldPath) {
		if (
			segment.kind === GDT_PATH_SEGMENT_KIND.Field &&
			(schema.kind === GDT_SCHEMA_KIND.Group ||
				schema.kind === GDT_SCHEMA_KIND.Record)
		) {
			const field = schema.fields[segment.index];
			if (!field) return undefined;
			const duplicateCount = schema.fields.filter(
				(entry) => entry.name === field.name,
			).length;
			const duplicateSuffix = duplicateCount > 1 ? `~2${segment.index}` : "";
			id += `/${escapeGdtName(field.name)}${duplicateSuffix}`;
			schema = field.schema;
			continue;
		}
		if (
			segment.kind === GDT_PATH_SEGMENT_KIND.Variant &&
			schema.kind === GDT_SCHEMA_KIND.Adt
		) {
			const variant = schema.variants.find(
				(entry) => entry.discriminant === segment.discriminant,
			);
			if (!variant) return undefined;
			id += `/${escapeGdtName(variant.name)}~4${variant.discriminant}`;
			schema = variant.schema;
			continue;
		}
		return undefined;
	}
	return id;
}

/** Checks whether a value is numeric. */
function isNumber(
	value: Any,
): value is F32 | F64 | I16 | I32 | I64 | U16 | U32 | U64 {
	const type = (value.constructor as { readonly TYPE?: string }).TYPE;
	return (
		type === DataTypes.F32 ||
		type === DataTypes.F64 ||
		type === DataTypes.I16 ||
		type === DataTypes.I32 ||
		type === DataTypes.I64 ||
		type === DataTypes.U16 ||
		type === DataTypes.U32 ||
		type === DataTypes.U64
	);
}

/** Convert a received declaration into its serializable schema counterpart. */
export function schemaFromDeclaration(declaration: Any): GdtSchema {
	if (isNumber(declaration)) return { kind: GDT_SCHEMA_KIND.NumberSized };
	if (declaration instanceof Message) return { kind: GDT_SCHEMA_KIND.Message };
	if (declaration instanceof Enum)
		return {
			kind: GDT_SCHEMA_KIND.Enum,
			variants: declaration
				.get_variants()
				.map(({ name, discriminant }) => ({ name, discriminant })),
		};
	if (declaration instanceof ADT)
		return {
			kind: GDT_SCHEMA_KIND.Adt,
			variants: declaration
				.get_variants()
				.map(({ name, discriminant, value }) => ({
					name,
					discriminant,
					schema: schemaFromDeclaration(value),
				})),
		};
	if (declaration instanceof GdtRecord || declaration instanceof Group)
		return {
			kind:
				declaration instanceof GdtRecord
					? GDT_SCHEMA_KIND.Record
					: GDT_SCHEMA_KIND.Group,
			fields: Array.from(declaration, ({ name, value }) => ({
				name,
				schema: schemaFromDeclaration(value),
			})),
		};
	return { kind: GDT_SCHEMA_KIND.Message };
}

/** Handles gdt schemas match. */
export function gdtSchemasMatch(
	expected: GdtSchema,
	actualDeclaration: Any,
): boolean {
	return gdtSchemasMatchSchema(
		expected,
		schemaFromDeclaration(actualDeclaration),
	);
}

/** Compares a saved binding schema with a schema already compiled for a topic. */
function gdtSchemasMatchSchema(
	expected: GdtSchema,
	actualSchema: GdtSchema,
): boolean {
	return (
		JSON.stringify(parseGdtSchema(expected)) === JSON.stringify(actualSchema)
	);
}

/** Append schema fields. */
function appendSchemaFields(
	schema: GdtSchema,
	path: readonly GdtPathSegment[],
	label: string,
	fields: GdtSelectableField[],
): void {
	if (
		schema.kind === GDT_SCHEMA_KIND.NumberSized ||
		schema.kind === GDT_SCHEMA_KIND.Message ||
		schema.kind === GDT_SCHEMA_KIND.Enum
	) {
		fields.push({
			path,
			pathKey: gdtPathKey(path),
			label: label || "Value",
			kind:
				schema.kind === GDT_SCHEMA_KIND.NumberSized
					? GDT_FIELD_KIND.Number
					: GDT_FIELD_KIND.Text,
		});
		return;
	}
	if (
		schema.kind === GDT_SCHEMA_KIND.Record ||
		schema.kind === GDT_SCHEMA_KIND.Group
	) {
		schema.fields.forEach((field, index) =>
			appendSchemaFields(
				field.schema,
				[...path, { kind: GDT_PATH_SEGMENT_KIND.Field, index }],
				label ? `${label} / ${field.name}` : field.name,
				fields,
			),
		);
		return;
	}
	schema.variants.forEach((variant) =>
		appendSchemaFields(
			variant.schema,
			[
				...path,
				{
					kind: GDT_PATH_SEGMENT_KIND.Variant,
					discriminant: variant.discriminant,
				},
			],
			label ? `${label} / ${variant.name}` : variant.name,
			fields,
		),
	);
}

/** Lists schema fields. */
export function listSchemaFields(
	schema: GdtSchema,
): readonly GdtSelectableField[] {
	const fields: GdtSelectableField[] = [];
	appendSchemaFields(schema, [], "", fields);
	return fields;
}

/** Handles scalar value. */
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

/** Flatten value. */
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
			const activeValue =
				active?.discriminant === variant.discriminant
					? active.value
					: undefined;
			flattenValue(
				variant.value,
				activeValue,
				[
					...path,
					{
						kind: GDT_PATH_SEGMENT_KIND.Variant,
						discriminant: variant.discriminant,
					},
				],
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
				[...path, { kind: GDT_PATH_SEGMENT_KIND.Field, index }],
				label ? `${label} / ${field.name}` : field.name,
				output,
			),
		);
		return;
	}
	const kind = isNumber(declaration)
		? GDT_FIELD_KIND.Number
		: declaration instanceof Message || declaration instanceof Enum
			? GDT_FIELD_KIND.Text
			: undefined;
	if (!kind) return;
	output.push({
		path,
		pathKey: gdtPathKey(path),
		label: label || "Value",
		kind,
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

/** Returns gdt field value. */
export function getGdtFieldValue(
	info: TopicInfo,
	value: Any,
	path: readonly GdtPathSegment[],
): GdtFieldValue | undefined {
	const key = gdtPathKey(path);
	return flattenGdtTopicValue(info, value).find(
		(field) => field.pathKey === key,
	);
}

/** Validates a binding's schema and resolves its selected scalar value. */
export function resolveGdtBindingValue(
	binding: GdtTopicBinding,
	info: TopicInfo,
	value: Any,
): GdtBindingValueResult {
	return (
		resolveGdtBindingValues([binding], info, value)[0] ?? {
			status: GDT_VALUE_STATUS.Unavailable,
		}
	);
}

/** Compiles one topic update for resolving current and late-joining bindings. */
export function createGdtBindingBatch(
	info: TopicInfo,
	value: Any,
): GdtBindingBatch {
	const actualSchema = schemaFromDeclaration(info.declaration);
	const fieldsByPath = new Map(
		flattenGdtTopicValue(info, value).map((field) => [field.pathKey, field]),
	);
	return {
		/** Resolves bindings against the compiled topic update. */
		resolve(bindings) {
			return bindings.map((binding) => {
				if (!gdtSchemasMatchSchema(binding.manualSchema, actualSchema))
					return { status: GDT_VALUE_STATUS.SchemaMismatch };
				const field = fieldsByPath.get(gdtPathKey(binding.fieldPath));
				if (!field || field.value === undefined)
					return { status: GDT_VALUE_STATUS.Unavailable };
				return {
					status: GDT_VALUE_STATUS.Ready,
					field: { ...field, value: field.value },
				};
			});
		},
	};
}

/** Resolves selected fields together so one topic update is flattened only once. */
export function resolveGdtBindingValues(
	bindings: readonly GdtTopicBinding[],
	info: TopicInfo,
	value: Any,
): readonly GdtBindingValueResult[] {
	if (bindings.length === 0) return [];
	return createGdtBindingBatch(info, value).resolve(bindings);
}

/** Normalize user-edited schemas before saving them as JSON. */
export function parseGdtSchema(value: unknown, depth = 0): GdtSchema {
	if (
		depth > MAX_GDT_SCHEMA_DEPTH ||
		!value ||
		typeof value !== "object" ||
		Array.isArray(value)
	)
		return { kind: GDT_SCHEMA_KIND.NumberSized };
	const record = value as Record<string, unknown>;
	if (record.kind === GDT_SCHEMA_KIND.Message)
		return { kind: GDT_SCHEMA_KIND.Message };
	if (record.kind === GDT_SCHEMA_KIND.Enum) {
		const variants = Array.isArray(record.variants)
			? record.variants
					.flatMap((item, index) => {
						if (!item || typeof item !== "object") return [];
						const entry = item as Record<string, unknown>;
						if (typeof entry.name !== "string" || !entry.name.trim()) return [];
						return [
							{
								name: entry.name.slice(0, MAX_GDT_SCHEMA_NAME_LENGTH),
								discriminant: Number.isSafeInteger(entry.discriminant)
									? Number(entry.discriminant)
									: index,
							},
						];
					})
					.slice(0, MAX_GDT_SCHEMA_ITEMS)
			: [];
		return { kind: GDT_SCHEMA_KIND.Enum, variants };
	}
	if (
		record.kind === GDT_SCHEMA_KIND.Record ||
		record.kind === GDT_SCHEMA_KIND.Group
	) {
		const fields = Array.isArray(record.fields)
			? record.fields
					.flatMap((item) => {
						if (!item || typeof item !== "object") return [];
						const entry = item as Record<string, unknown>;
						if (typeof entry.name !== "string" || !entry.name.trim()) return [];
						return [
							{
								name: entry.name.slice(0, MAX_GDT_SCHEMA_NAME_LENGTH),
								schema: parseGdtSchema(entry.schema, depth + 1),
							},
						];
					})
					.slice(0, MAX_GDT_SCHEMA_ITEMS)
			: [];
		return { kind: record.kind, fields };
	}
	if (record.kind === GDT_SCHEMA_KIND.Adt) {
		const variants = Array.isArray(record.variants)
			? record.variants
					.flatMap((item, index) => {
						if (!item || typeof item !== "object") return [];
						const entry = item as Record<string, unknown>;
						if (typeof entry.name !== "string" || !entry.name.trim()) return [];
						return [
							{
								name: entry.name.slice(0, MAX_GDT_SCHEMA_NAME_LENGTH),
								discriminant: Number.isSafeInteger(entry.discriminant)
									? Number(entry.discriminant)
									: index,
								schema: parseGdtSchema(entry.schema, depth + 1),
							},
						];
					})
					.slice(0, MAX_GDT_SCHEMA_ITEMS)
			: [];
		return { kind: GDT_SCHEMA_KIND.Adt, variants };
	}
	return { kind: GDT_SCHEMA_KIND.NumberSized };
}

/** Renders the parseGdtTopicBinding component. */
export function parseGdtTopicBinding(
	value: unknown,
): GdtTopicBinding | undefined {
	if (!value || typeof value !== "object" || Array.isArray(value))
		return undefined;
	const entry = value as Record<string, unknown>;
	if (typeof entry.topicName !== "string") return undefined;
	const topicName = entry.topicName.trim();
	if (
		!topicName ||
		topicName.length > MAX_GDT_TOPIC_NAME_LENGTH ||
		[...topicName].some((character) => {
			const code = character.charCodeAt(0);
			return code <= 0x1f || code === 0x7f;
		})
	)
		return undefined;
	const fieldPath = Array.isArray(entry.fieldPath)
		? entry.fieldPath
				.flatMap((segment): GdtPathSegment[] => {
					if (!segment || typeof segment !== "object") return [];
					const part = segment as Record<string, unknown>;
					if (
						part.kind === GDT_PATH_SEGMENT_KIND.Field &&
						Number.isSafeInteger(part.index) &&
						Number(part.index) >= 0
					)
						return [
							{ kind: GDT_PATH_SEGMENT_KIND.Field, index: Number(part.index) },
						];
					if (
						part.kind === GDT_PATH_SEGMENT_KIND.Variant &&
						Number.isSafeInteger(part.discriminant)
					)
						return [
							{
								kind: GDT_PATH_SEGMENT_KIND.Variant,
								discriminant: Number(part.discriminant),
							},
						];
					return [];
				})
				.slice(0, MAX_GDT_BINDING_UNIT_LENGTH)
		: [];
	return {
		topicName,
		fieldPath,
		manualSchema: parseGdtSchema(entry.manualSchema),
		unit:
			typeof entry.unit === "string"
				? entry.unit.slice(0, MAX_GDT_BINDING_UNIT_LENGTH)
				: "",
	};
}
