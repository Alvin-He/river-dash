import { describe, expect, it } from "vitest";
import {
	addDashboardModule,
	createInitialLayout,
	DEFAULT_SURFACE,
	MODULE_KIND,
	fitLayoutToWidth,
	MODULE_CATALOG,
	layoutIsValid,
	listModules,
	MAX_MODULES_PER_KIND,
	parseSavedLayout,
	removeDashboardModule,
	requiredSurfaceHeight,
} from "./dashboardLayout";
import {
	addLayoutConfiguration,
	parseImportedLayoutConfiguration,
	parseLayoutSnapshot,
	serializeLayoutConfiguration,
} from "./layoutConfigurations";

const active = () => createInitialLayout();

describe("dashboard module membership", () => {
	it("adds independently identified copies that never overlap the current layout", () => {
		const first = addDashboardModule(
			active(),
			MODULE_KIND.Graphs,
			DEFAULT_SURFACE.width,
		);
		const second = addDashboardModule(
			first.layout,
			MODULE_KIND.Telemetry,
			DEFAULT_SURFACE.width,
		);
		expect(first.id).toBe(`${MODULE_KIND.Graphs}-1`);
		expect(second.id).toBe(`${MODULE_KIND.Telemetry}-1`);
		expect(Object.keys(second.layout)).toHaveLength(8);
		expect(
			listModules(second.layout)
				.filter(
					(item) =>
						item.kind === MODULE_KIND.Graphs ||
						item.kind === MODULE_KIND.Telemetry,
				)
				.map((item) => item.label),
		).toEqual([
			"Telemetry overview 1",
			"Time series graph 1",
			"Time series graph 2",
			"Telemetry overview 2",
		]);
		expect(parseSavedLayout({ version: 1, layout: second.layout })).toEqual(
			second.layout,
		);
		expect(requiredSurfaceHeight(second.layout)).toBeGreaterThanOrEqual(
			DEFAULT_SURFACE.height,
		);
	});

	it("can remove every module and restore all module types from an empty layout", () => {
		let layout = active();
		for (const id of Object.keys(layout))
			layout = removeDashboardModule(layout, id);
		expect(listModules(layout)).toEqual([]);
		expect(parseSavedLayout({ version: 1, layout })).toEqual({});
		expect(() => removeDashboardModule(layout, MODULE_KIND.Graphs)).toThrow();
		for (const { kind } of MODULE_CATALOG) {
			const restored = addDashboardModule(layout, kind, 480);
			expect(restored.id).toBe(kind);
			layout = restored.layout;
		}
		expect(
			layoutIsValid(layout, {
				width: 480,
				height: requiredSurfaceHeight(layout),
			}),
		).toBe(true);
		expect(layout[MODULE_KIND.Graphs].width).toBe(480);
	});

	it("caps repeatable and singleton instances and rejects unknown IDs", () => {
		let layout = active();
		for (let i = 1; i < MAX_MODULES_PER_KIND; i++) {
			layout = addDashboardModule(
				layout,
				MODULE_KIND.Graphs,
				DEFAULT_SURFACE.width,
			).layout;
		}
		expect(() =>
			addDashboardModule(layout, MODULE_KIND.Graphs, DEFAULT_SURFACE.width),
		).toThrow(/maximum/);
		expect(
			parseSavedLayout({
				version: 1,
				layout: { ...active(), dangerous: active().graphs },
			}),
		).toBeNull();
		expect(() =>
			addDashboardModule(layout, MODULE_KIND.Controls, DEFAULT_SURFACE.width),
		).toThrow(/maximum/);
		const withoutControls = removeDashboardModule(layout, MODULE_KIND.Controls);
		expect(parseSavedLayout({ version: 1, layout: withoutControls })).toEqual(
			withoutControls,
		);
		expect(
			parseSavedLayout({
				version: 1,
				layout: {
					...active(),
					[`${MODULE_KIND.Controls}-1`]: active()[MODULE_KIND.Controls],
				},
			}),
		).toBeNull();
		expect(
			parseSavedLayout({
				version: 1,
				layout: JSON.parse(
					'{"__proto__": {"x":0,"y":0,"width":350,"height":350}}',
				),
			}),
		).toBeNull();
	});

	it("reflows dynamically populated layouts on narrow screens without changing saved geometry", () => {
		const added = addDashboardModule(
			active(),
			MODULE_KIND.Graphs,
			DEFAULT_SURFACE.width,
		);
		const original = structuredClone(added.layout);
		const packed = fitLayoutToWidth(added.layout, 420, DEFAULT_SURFACE.width);
		expect(Object.keys(packed)).toHaveLength(Object.keys(original).length);
		expect(
			layoutIsValid(packed, {
				width: 420,
				height: requiredSurfaceHeight(packed),
			}),
		).toBe(true);
		expect(added.layout).toEqual(original);
	});

	it("saves and imports instance membership with independent per-instance settings", () => {
		const added = addDashboardModule(
			active(),
			MODULE_KIND.Graphs,
			DEFAULT_SURFACE.width,
		);
		const layout = removeDashboardModule(added.layout, MODULE_KIND.Telemetry);
		const snapshot = {
			version: 1,
			referenceWidth: DEFAULT_SURFACE.width,
			layout,
			moduleSettings: {
				[MODULE_KIND.Graphs]: {
					windowSeconds: 60,
					endOffsetSeconds: 0,
					tickSeconds: null,
					yRange: null,
					channels: {},
				},
				[`${MODULE_KIND.Graphs}-1`]: {
					windowSeconds: 120,
					endOffsetSeconds: 10,
					tickSeconds: 15,
					yRange: null,
					channels: {},
				},
			},
		};
		const parsed = parseLayoutSnapshot(snapshot);
		expect(parsed?.moduleSettings?.[`${MODULE_KIND.Graphs}-1`]).toMatchObject({
			windowSeconds: 120,
		});
		const [saved] = addLayoutConfiguration([], "Two graphs", snapshot);
		const imported = parseImportedLayoutConfiguration(
			serializeLayoutConfiguration(saved),
		);
		expect(imported.snapshot).toEqual(saved.snapshot);
		expect(Object.keys(imported.snapshot.layout)).not.toContain(
			MODULE_KIND.Telemetry,
		);
	});

	it("accepts older full-layout presets and rejects settings for non-existent panels", () => {
		expect(
			parseLayoutSnapshot({
				version: 1,
				referenceWidth: DEFAULT_SURFACE.width,
				layout: active(),
			}),
		).not.toBeNull();
		const snapshot = {
			version: 1,
			referenceWidth: DEFAULT_SURFACE.width,
			layout: active(),
			moduleSettings: { [`${MODULE_KIND.Graphs}-1`]: { channels: {} } },
		};
		expect(parseLayoutSnapshot(snapshot)).toBeNull();
	});
});
