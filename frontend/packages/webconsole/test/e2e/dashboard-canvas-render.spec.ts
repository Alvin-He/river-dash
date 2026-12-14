import { expect, test } from "@playwright/test";

declare global {
	interface Window {
		__dashboardCanvasProbe?: {
			canvasRenders: number;
			telemetryUpdates: number;
		};
	}
}

test("GDT telemetry updates do not rerender the dashboard canvas", async ({
	page,
}) => {
	await page.goto("/test/e2e/fixtures/dashboard-canvas-render.html");
	await expect(
		page.getByRole("region", { name: "Movable dashboard modules" }),
	).toBeVisible();
	await expect
		.poll(() =>
			page.evaluate(() => window.__dashboardCanvasProbe?.telemetryUpdates ?? 0),
		)
		.toBeGreaterThan(1);

	const before = await page.evaluate(() => window.__dashboardCanvasProbe);
	if (!before)
		throw new Error("Dashboard canvas render probe was not installed");
	await expect
		.poll(() =>
			page.evaluate(() => window.__dashboardCanvasProbe?.telemetryUpdates ?? 0),
		)
		.toBeGreaterThan(before.telemetryUpdates + 1);

	const after = await page.evaluate(() => window.__dashboardCanvasProbe);
	expect(after?.canvasRenders).toBe(before.canvasRenders);
});
