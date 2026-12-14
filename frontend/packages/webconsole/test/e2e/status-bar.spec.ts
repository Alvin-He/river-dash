import { expect, test } from "@playwright/test";
import { ACCESS_ROLE, type AccessRole_t } from "../../src/auth/accessRole";

// Isolate the UI from real authentication, backend and stand hardware.
async function openDashboard(
	page: import("@playwright/test").Page,
	role: AccessRole_t = ACCESS_ROLE.Operator,
) {
	await page.route("**/api/client-role", (route) =>
		route.fulfill({ json: { role } }),
	);
	await page.route("**/api/configs", (route) => route.fulfill({ json: [] }));
	await page.routeWebSocket("ws://127.0.0.1:9090/stream/ws", () => {});
	await page.goto("/");
	if (role === "operator")
		await page.getByRole("button", { name: "Open live dashboard" }).click();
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
	await page.reload();
	await page.getByRole("button", { name: "Open live dashboard" }).click();
	await expect(
		page.getByRole("region", { name: "Status bar" }),
	).toHaveAttribute("data-position", "top");
	await expect(page.getByRole("region", { name: "Status bar" })).toBeVisible();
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
	await expect(bar.getByText("Stand: Unknown", { exact: true })).toBeVisible();
	await bar.getByRole("button", { name: /Status details:/ }).click();
	await expect(
		page.getByRole("region", { name: "Status details" }),
	).toContainText("Unknown");
	const details = page.getByRole("region", { name: "Status details" });
	await expect(
		details.getByRole("heading", { name: "Pending commands — Live" }),
	).toBeVisible();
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
