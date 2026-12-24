import { U32 } from "@river-dash/global-data-source/types/types";

/** Reads the backend's typed U32 0/1 connection report. */
export function parseConnectionReport(data: unknown): boolean | undefined {
	const value = data instanceof U32 ? data.get() : data;
	if (value === 0) return false;
	if (value === 1) return true;
	if (typeof value !== "object" || value === null) return undefined;
	const int = (value as { int?: unknown }).int;
	if (int === 0) return false;
	if (int === 1) return true;
	return undefined;
}
