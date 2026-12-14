/** Discriminants used by normalized GDT declaration schemas. */
export const GDT_SCHEMA_KIND = {
	NumberSized: "number-sized",
	Message: "message",
	Enum: "enum",
	Record: "record",
	Group: "group",
	Adt: "adt",
} as const;
export type GdtSchemaKind_t =
	(typeof GDT_SCHEMA_KIND)[keyof typeof GDT_SCHEMA_KIND];

/** Path segment kinds used when selecting a field or ADT variant. */
export const GDT_PATH_SEGMENT_KIND = {
	Field: "field",
	Variant: "variant",
} as const;
/** UI states used while resolving a configured GDT field. */
export const GDT_VALUE_STATUS = {
	Waiting: "waiting",
	Ready: "ready",
	SchemaMismatch: "schema-mismatch",
	Unavailable: "unavailable",
	NotSet: "not-set",
} as const;
