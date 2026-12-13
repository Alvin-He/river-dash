/** Layout preferences are local to this browser and access role. */
import { ACCESS_ROLE, type AccessRole_t } from "../../accessRole";

export type LayoutScope_t = AccessRole_t;

/** Preserve existing operator keys while keeping viewer preferences separate. */
export function layoutStorageKey(key: string, scope: LayoutScope_t): string {
    return scope === ACCESS_ROLE.Viewer ? `${key}:viewer` : key;
}
