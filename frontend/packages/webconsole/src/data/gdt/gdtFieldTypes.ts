/** Scalar value kinds that GDT field bindings can expose to display modules. */
export const GDT_FIELD_KIND = {
	Number: "number",
	Text: "text",
	/** Reserved kind; Boolean field resolution is not implemented. */
	Boolean: "boolean",
} as const;

export type GdtFieldKind_t =
	(typeof GDT_FIELD_KIND)[keyof typeof GDT_FIELD_KIND];

export type NumericTextKind_t = Exclude<
	GdtFieldKind_t,
	typeof GDT_FIELD_KIND.Boolean
>;

/** Hides the internal GDT namespace in user-facing channel labels. */
export function gdtChannelDisplayName(id: string): string {
	return id.startsWith("gdt/") ? id.slice("gdt/".length) : id;
}
