# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: packages\webconsole\e2e\status-bar.spec.ts >> live monitoring does not expose simulator controls or mock status
- Location: packages\webconsole\e2e\status-bar.spec.ts:69:1

# Error details

```
Error: page.goto: Protocol error (Page.navigate): Cannot navigate to invalid URL
Call log:
  - navigating to "/?telemetrySource=gdt", waiting until "load"

```

# Test source

```ts
  1  | import { expect, test } from "@playwright/test";
  2  | 
  3  | // Isolate the UI from real authentication, backend and stand hardware.
  4  | async function openDashboard(
  5  | 	page: import("@playwright/test").Page,
  6  | 	role: "operator" | "viewer" = "operator",
  7  | 	url = "/",
  8  | ) {
  9  | 	await page.route("**/api/client-role", (route) =>
  10 | 		route.fulfill({ json: { role } }),
  11 | 	);
  12 | 	await page.route("**/api/configs", (route) => route.fulfill({ json: [] }));
> 13 | 	await page.goto(url);
     |             ^ Error: page.goto: Protocol error (Page.navigate): Cannot navigate to invalid URL
  14 | 	await expect(page.getByRole("region", { name: "Status bar" })).toBeVisible();
  15 | }
  16 | 
  17 | test("status bar docks horizontally, disappears and restores with either shortcut", async ({
  18 | 	page,
  19 | }) => {
  20 | 	await openDashboard(page);
  21 | 	const bar = page.getByRole("region", { name: "Status bar" });
  22 | 	const menu = page.getByRole("button", {
  23 | 		name: "Toggle console menu (Shift+M)",
  24 | 	});
  25 | 	await expect(bar).toHaveAttribute("data-position", "bottom");
  26 | 	const bottom = await bar.boundingBox();
  27 | 	await menu.click();
  28 | 	await page.getByRole("button", { name: /Dock at top/ }).click();
  29 | 	await expect(bar).toHaveAttribute("data-position", "top");
  30 | 	const top = await bar.boundingBox();
  31 | 	expect(top!.y).toBeLessThan(bottom!.y);
  32 | 	expect(top!.width).toBe(bottom!.width);
  33 | 	await menu.click();
  34 | 	await page.getByRole("button", { name: /Hide status bar/ }).click();
  35 | 	await expect(bar).toHaveCount(0);
  36 | 	await expect(menu).toHaveCount(0);
  37 | 	await page.keyboard.press("Shift+S");
  38 | 	await expect(bar).toBeVisible();
  39 | 	await page.keyboard.press("Shift+S");
  40 | 	await page.keyboard.press("Shift+M");
  41 | 	await page.getByRole("button", { name: /Show status bar/ }).click();
  42 | 	await expect(bar).toBeVisible();
  43 | 	await expect(bar).toHaveAttribute("data-position", "top");
  44 | });
  45 | 
  46 | test("viewer can recover menu and inspect status but not unlock layout", async ({
  47 | 	page,
  48 | }) => {
  49 | 	await openDashboard(page, "viewer");
  50 | 	const bar = page.getByRole("region", { name: "Status bar" });
  51 | 	await expect(bar.getByText("Stand: Simulation", { exact: true })).toBeVisible();
  52 | 	await bar.getByRole("button", { name: /Status details:/ }).click();
  53 | 	await expect(
  54 | 		page.getByRole("region", { name: "Status details" }),
  55 | 	).toContainText("Simulation");
  56 | 	const details = page.getByRole("region", { name: "Status details" });
  57 | 	await expect(details.getByRole("heading", { name: "Pending commands", exact: true })).toBeVisible();
  58 | 	await expect(details.getByRole("heading", { name: "Latest error / critical log" })).toHaveCount(0);
  59 | 	await expect(details).not.toContainText("GDT");
  60 | 	await expect(bar).not.toContainText("GDT");
  61 | 	await page.keyboard.press("Escape");
  62 | 	await page.keyboard.press("Shift+M");
  63 | 	await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  64 | 	await expect(page.getByRole("button", { name: /Edit layout/ })).toHaveCount(
  65 | 		0,
  66 | 	);
  67 | });
  68 | 
  69 | test("live monitoring does not expose simulator controls or mock status", async ({ page }) => {
  70 | 	await openDashboard(page, "operator", "/?telemetrySource=gdt");
  71 | 	const bar = page.getByRole("region", { name: "Status bar" });
  72 | 	await expect(bar).toContainText("Stand: Unknown");
  73 | 	await expect(bar).toContainText("Pending: Unavailable");
  74 | 	await expect(page.getByText("Monitoring only", { exact: true })).toBeVisible();
  75 | 	await expect(page.getByText("Reported valve states", { exact: true })).toBeVisible();
  76 | 	await expect(page.getByText("Unavailable in live sessions")).toBeVisible();
  77 | 	await expect(page.getByRole("button", { name: "SAFE", exact: false })).toHaveCount(0);
  78 | 	await bar.getByRole("button", { name: /Status details:/ }).click();
  79 | 	await expect(page.getByRole("region", { name: "Status details" })).toContainText("Latest error / critical log");
  80 | });
  81 | 
```