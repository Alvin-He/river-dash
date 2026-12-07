import { expect, test } from "@playwright/test";

// Isolate the UI from real authentication, backend and stand hardware.
async function openDashboard(
	page: import("@playwright/test").Page,
	role: "operator" | "viewer" = "operator",
	url = "/?telemetrySource=demo",
) {
	await page.route("**/api/client-role", (route) =>
		route.fulfill({ json: { role } }),
	);
	await page.route("**/api/configs", (route) => route.fulfill({ json: [] }));
	await page.goto(url);
	if (role === "operator" && new URL(url, "http://localhost").searchParams.get("telemetrySource") !== "demo") {
		await page.getByRole("button", { name: "Open live dashboard" }).click();
	}
	await expect(page.getByRole("region", { name: "Status bar" })).toBeVisible();
}

test("status bar docks horizontally, disappears and restores with either shortcut", async ({
	page,
}) => {
	await openDashboard(page);
	const bar = page.getByRole("region", { name: "Status bar" });
	const menu = page.getByRole("button", {
		name: "Toggle console menu (Shift+M)",
	});
	await expect(bar).toHaveAttribute("data-position", "bottom");
	const bottom = await bar.boundingBox();
	await menu.click();
	await page.getByRole("button", { name: /Dock at top/ }).click();
	await expect(bar).toHaveAttribute("data-position", "top");
	const top = await bar.boundingBox();
	expect(top!.y).toBeLessThan(bottom!.y);
	expect(top!.width).toBe(bottom!.width);
	await menu.click();
	await page.getByRole("button", { name: /Hide status bar/ }).click();
	await expect(bar).toHaveCount(0);
	await expect(menu).toHaveCount(0);
	await page.keyboard.press("Shift+S");
	await expect(bar).toBeVisible();
	await page.keyboard.press("Shift+S");
	await page.keyboard.press("Shift+M");
	await page.getByRole("button", { name: /Show status bar/ }).click();
	await expect(bar).toBeVisible();
	await expect(bar).toHaveAttribute("data-position", "top");
});

test("viewer can recover menu, inspect status, and lock or unlock layout", async ({
	page,
}) => {
	await openDashboard(page, "viewer");
	const bar = page.getByRole("region", { name: "Status bar" });
	await expect(bar.getByText("Stand: Simulation", { exact: true })).toBeVisible();
	await bar.getByRole("button", { name: /Status details:/ }).click();
	await expect(
		page.getByRole("region", { name: "Status details" }),
	).toContainText("Simulation");
	const details = page.getByRole("region", { name: "Status details" });
	await expect(details.getByRole("heading", { name: "Pending commands", exact: true })).toBeVisible();
	await expect(details.getByRole("heading", { name: "Latest error / critical log" })).toHaveCount(0);
	await expect(details).not.toContainText("GDT");
	await expect(bar).not.toContainText("GDT");
	await page.keyboard.press("Escape");
	await page.keyboard.press("Shift+M");
	await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
	await expect(page.getByRole("button", { name: /Lock layout/ })).toBeVisible();
	await page.getByRole("button", { name: /Lock layout/ }).click();
	await page.keyboard.press("Shift+M");
	await expect(page.getByRole("button", { name: /Edit layout/ })).toBeVisible();
});

test("live monitoring does not expose simulator controls or mock status", async ({ page }) => {
	await openDashboard(page, "operator", "/?experimentalStream=0");
	const bar = page.getByRole("region", { name: "Status bar" });
	await expect(bar).toContainText("Stand: Unknown");
	await expect(bar).toContainText("Pending: Unavailable");
	await expect(page.getByText("Monitoring only", { exact: true })).toBeVisible();
	await expect(page.getByText("Reported valve states", { exact: true })).toBeVisible();
	await expect(page.getByText("Unavailable in live sessions")).toBeVisible();
	await expect(page.getByRole("button", { name: "SAFE", exact: false })).toHaveCount(0);
	await bar.getByRole("button", { name: /Status details:/ }).click();
	await expect(page.getByRole("region", { name: "Status details" })).toContainText("Latest error / critical log");
});

test("named layouts restore status bar placement and persist it across reloads", async ({ page }) => {
	await openDashboard(page);
	const bar = page.getByRole("region", { name: "Status bar" });
	const menu = page.getByRole("button", { name: "Toggle console menu (Shift+M)" });
	await menu.click();
	await page.getByRole("button", { name: /Dock at top/ }).click();
	await expect(bar).toHaveAttribute("data-position", "top");
	await menu.click();
	await page.getByLabel("Configuration name").fill("Top bar");
	await page.getByRole("button", { name: "Save", exact: true }).click();
	await page.getByRole("button", { name: /Dock at bottom/ }).click();
	await expect(bar).toHaveAttribute("data-position", "bottom");
	await menu.click();
	await page.getByLabel("Configuration name").fill("Bottom bar");
	await page.getByRole("button", { name: "Save", exact: true }).click();
	const saved = page.getByRole("list", { name: "Saved layout configurations" });
	await saved.getByRole("listitem").filter({ hasText: "Top bar" }).getByRole("button", { name: "Load" }).click();
	await expect(bar).toHaveAttribute("data-position", "top");
	await menu.click();
	await saved.getByRole("listitem").filter({ hasText: "Bottom bar" }).getByRole("button", { name: "Load" }).click();
	await expect(bar).toHaveAttribute("data-position", "bottom");
	await menu.click();
	await page.getByRole("button", { name: /Dock at top/ }).click();
	await page.reload();
	await expect(bar).toHaveAttribute("data-position", "top");
});
