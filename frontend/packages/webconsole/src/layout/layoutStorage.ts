/** Layout preferences are local to this browser and access role. */
export type LayoutScope = "operator" | "viewer";

/** Preserve existing operator keys while keeping viewer preferences separate. */
export function layoutStorageKey(key: string, scope: LayoutScope): string {
    return scope === "viewer" ? `${key}:viewer` : key;
}
