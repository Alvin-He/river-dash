# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: packages\webconsole\e2e\controller.spec.ts >> operator cannot manually operate valves in SAFE and sees a rejected request
- Location: packages\webconsole\e2e\controller.spec.ts:26:1

# Error details

```
Error: page.goto: Protocol error (Page.navigate): Cannot navigate to invalid URL
Call log:
  - navigating to "/controller-test.html", waiting until "load"

```

# Test source

```ts
  1  | import { expect, test } from "@playwright/test";
  2  | 
  3  | /** These browser tests act on visible controls, not React state or mock internals. */
  4  | test.beforeEach(async ({ page }) => {
> 5  |   await page.goto("/controller-test.html");
     |              ^ Error: page.goto: Protocol error (Page.navigate): Cannot navigate to invalid URL
  6  | });
  7  | 
  8  | test("operator sees sent, acknowledged, and then separately reported valve status", async ({ page }) => {
  9  |   const controls = page.getByRole("region", { name: "Operator controls" });
  10 |   const simulator = page.getByRole("region", { name: "Simulated stand controls" });
  11 | 
  12 |   await controls.getByRole("button", { name: /Open Oxidizer fill \(mock\); Available/ }).click();
  13 |   await expect(controls.getByRole("status")).toContainText("Valve OF OPEN: request sent");
  14 |   await expect(controls.getByText("Reported:", { exact: false }).filter({ hasText: "CLOSED" })).toBeVisible();
  15 | 
  16 |   await simulator.getByRole("button", { name: "Evaluate next request (mock)" }).click();
  17 |   await expect(controls.getByRole("status")).toContainText("Valve OF OPEN: mock acknowledged");
  18 |   // The mock acceptance alone must not change the reported valve position.
  19 |   await expect(controls.getByText("Reported:", { exact: false }).filter({ hasText: "CLOSED" })).toBeVisible();
  20 | 
  21 |   await simulator.getByRole("button", { name: "Publish accepted valve report (mock)" }).click();
  22 |   await expect(controls.getByRole("status")).toContainText("Valve OF OPEN: matching simulated report");
  23 |   await expect(controls.getByText("Reported:", { exact: false }).filter({ hasText: "OPEN" })).toBeVisible();
  24 | });
  25 | 
  26 | test("operator cannot manually operate valves in SAFE and sees a rejected request", async ({ page }) => {
  27 |   const controls = page.getByRole("region", { name: "Operator controls" });
  28 |   const simulator = page.getByRole("region", { name: "Simulated stand controls" });
  29 | 
  30 |   await simulator.getByRole("button", { name: "Simulate stand entering SAFE" }).click();
  31 |   await expect(controls.getByText("Manual valve controls unavailable in this reported mode.")).toBeVisible();
  32 |   await expect(controls.getByRole("button", { name: /Open Oxidizer fill/ })).toHaveCount(0);
  33 | 
  34 |   await controls.getByRole("button", { name: /Checkout\s+Available/ }).click();
  35 |   await simulator.getByRole("button", { name: "Reject next request (mock)" }).click();
  36 |   await expect(controls.getByRole("status")).toContainText("Mode CHECKOUT: rejected");
  37 |   await expect(controls.getByText("Manual valve controls unavailable in this reported mode.")).toBeVisible();
  38 | });
  39 | 
  40 | test("operator cannot submit invalid Fire timing from the panel", async ({ page }) => {
  41 |   const controls = page.getByRole("region", { name: "Operator controls" });
  42 |   const simulator = page.getByRole("region", { name: "Simulated stand controls" });
  43 | 
  44 |   await simulator.getByLabel("Reported mode").selectOption("PRESSURIZATION_FIRE");
  45 |   await controls.getByRole("textbox", { name: "Burn time (µs)" }).fill("0");
  46 |   await controls.getByRole("textbox", { name: "Ignition offset (µs)" }).fill("-15");
  47 |   await controls.getByRole("textbox", { name: "Propellant offset (µs)" }).fill("5");
  48 |   await expect(controls.getByText(/Burn time must be a positive whole number/)).toBeVisible();
  49 |   await expect(controls.getByRole("button", { name: "Fire (mock only)" })).toBeDisabled();
  50 |   await expect(controls.getByRole("status")).toHaveText("No requests yet");
  51 | });
  52 | 
```