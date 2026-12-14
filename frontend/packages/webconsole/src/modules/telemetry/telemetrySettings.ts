import {
	gdtPathKey,
	listSchemaFields,
	parseGdtTopicBinding,
	type GdtTopicBinding,
} from "../../data/gdt/gdtBinding";

/** Per-display GDT field selection and visibility, saved as JSON. */
export const TELEMETRY_SETTINGS_KEY = "river-dash-telemetry-overview-v2";
const MAX_SAVED_ROWS = 512;

export interface TelemetryDisplayRow {
	id: string;
	binding: GdtTopicBinding;
	visible: boolean;
}

export interface TelemetrySettings {
	rows: TelemetryDisplayRow[];
	autoDiscover?: boolean;
}

export const DEFAULT_TELEMETRY_SETTINGS: TelemetrySettings = {
	rows: [],
	autoDiscover: true,
};

/** Checks whether record. */
function isRecord(value: unknown): value is Record<string, unknown> {
	return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** Validate local storage and imported layout JSON before using it. */
export function parseTelemetrySettings(value: unknown): TelemetrySettings {
	if (!isRecord(value) || !Array.isArray(value.rows))
		return { ...DEFAULT_TELEMETRY_SETTINGS };
	const seen = new Set<string>();
	const rows = value.rows
		.flatMap((item, index): TelemetryDisplayRow[] => {
			if (!isRecord(item)) return [];
			const binding = parseGdtTopicBinding(item.binding);
			if (!binding) return [];
			const id =
				typeof item.id === "string" &&
				item.id.length > 0 &&
				item.id.length <= 128
					? item.id
					: `telemetry-row-${index}`;
			if (seen.has(id)) return [];
			seen.add(id);
			return [{ id, binding, visible: item.visible !== false }];
		})
		.slice(0, MAX_SAVED_ROWS);
	return { rows, autoDiscover: value.autoDiscover !== false };
}

/** Set telemetry row visibility. */
export function setTelemetryRowVisibility(
	settings: TelemetrySettings,
	id: string,
	visible: boolean,
): TelemetrySettings {
	return {
		...settings,
		rows: settings.rows.map((row) =>
			row.id === id ? { ...row, visible } : row,
		),
	};
}

/** Expand one selected topic into its scalar fields, showing at most five by default. */
export function addTelemetryTopic(
	settings: TelemetrySettings,
	binding: GdtTopicBinding,
	createId: () => string,
): TelemetrySettings {
	const existing = new Set(
		settings.rows.map(
			(row) => `${row.binding.topicName}:${gdtPathKey(row.binding.fieldPath)}`,
		),
	);
	const additions = listSchemaFields(binding.manualSchema).flatMap(
		(field): TelemetryDisplayRow[] => {
			const key = `${binding.topicName}:${gdtPathKey(field.path)}`;
			if (existing.has(key)) return [];
			existing.add(key);
			return [
				{
					id: createId(),
					binding: { ...binding, fieldPath: field.path },
					visible: true,
				},
			];
		},
	);
	return {
		...settings,
		rows: [...settings.rows, ...additions].slice(0, MAX_SAVED_ROWS),
	};
}

/** Remove telemetry row. */
export function removeTelemetryRow(
	settings: TelemetrySettings,
	id: string,
): TelemetrySettings {
	return { ...settings, rows: settings.rows.filter((row) => row.id !== id) };
}

/** Reads telemetry settings. */
export function readTelemetrySettings(
	key = TELEMETRY_SETTINGS_KEY,
): TelemetrySettings {
	try {
		return parseTelemetrySettings(
			JSON.parse(localStorage.getItem(key) ?? "null"),
		);
	} catch {
		return { ...DEFAULT_TELEMETRY_SETTINGS };
	}
}

/** Writes telemetry settings. */
export function writeTelemetrySettings(
	settings: TelemetrySettings,
	key = TELEMETRY_SETTINGS_KEY,
): void {
	try {
		localStorage.setItem(key, JSON.stringify(parseTelemetrySettings(settings)));
	} catch {
		// Browsers may block localStorage; keep the controls usable in memory.
	}
}
