import { expect, test, type Page } from "@playwright/test";

async function openDashboard(
	page: Page,
	role = "operator",
	url = "/?experimentalStream=0",
) {
	await page.route("**/api/client-role", (route) =>
		route.fulfill({ json: { role } }),
	);
	await page.route("**/api/configs", (route) => route.fulfill({ json: [] }));
	await page.routeWebSocket("ws://127.0.0.1:9090/stream/ws", () => {});
	await page.goto(url);
	const demo =
		new URL(url, "http://localhost").searchParams.get("telemetrySource") ===
		"demo";
	if (role === "operator")
		await page
			.getByRole("button", {
				name: demo ? "Open demo mode" : "Open live dashboard",
			})
			.click();
	await expect(page.getByRole("region", { name: "Status bar" })).toBeVisible();
}

async function openMenu(page: Page) {
	await page
		.getByRole("button", { name: "Toggle console menu (Shift+M)" })
		.click();
}

/** Docks a popup while tolerating the browser closing it during the click. */
async function dockPopup(popup: Page, title: string): Promise<void> {
	try {
		await popup
			.getByRole("button", { name: `Dock ${title}`, exact: true })
			.click();
	} catch (error) {
		if (!popup.isClosed()) throw error;
	}
}

const labels = [
	"Stand simulator",
	"Telemetry overview",
	"P&ID",
	"Stand controls / monitoring",
	"Communication log",
	"Time series graph",
];

test("operator can remove all modules, reload empty, and add each type", async ({
	page,
}) => {
	await openDashboard(page);
	await openMenu(page);
	const menu = page.getByRole("dialog", { name: "Console menu" });
	const list = menu.getByRole("list", { name: "Dashboard modules" });
	for (let remaining = labels.length; remaining > 0; remaining--) {
		await expect(list.getByRole("button", { name: /^Remove / })).toHaveCount(
			remaining,
		);
		await list
			.getByRole("button", { name: /^Remove / })
			.first()
			.click();
	}
	await page.reload();
	await page.getByRole("button", { name: "Open live dashboard" }).click();
	await expect(
		page.getByText(/No modules. Open the console menu/),
	).toBeVisible();
	for (const label of labels) {
		await openMenu(page);
		await menu.getByRole("button", { name: `+ ${label}`, exact: true }).click();
	}
	await expect(page.locator(".floating-module")).toHaveCount(labels.length);
	await page.reload();
	await page.getByRole("button", { name: "Open live dashboard" }).click();
	await expect(page.locator(".floating-module")).toHaveCount(labels.length);
});

test("operator can detach and dock every module without duplicating it", async ({
	page,
}) => {
	await openDashboard(page, "operator", "/?telemetrySource=demo");
	const panelTitles = [
		"Demo stand simulator",
		"Telemetry overview 1",
		"P&ID",
		"Mode & valve control",
		"Operator event log",
		"Time series graph 1",
	];
	for (const title of panelTitles) {
		const [popup] = await Promise.all([
			page.waitForEvent("popup"),
			page
				.getByRole("button", { name: `Pop out ${title}`, exact: true })
				.click(),
		]);
		const heading = popup.getByRole("heading", { name: title, exact: true });
		await expect(heading).toHaveCount(0);
		await expect(popup.getByText("Demo mode", { exact: true })).toHaveCount(0);
		await popup.keyboard.press("Shift+H");
		await expect(heading).toBeVisible();
		await expect(
			page.getByRole("heading", { name: title, exact: true }),
		).toHaveCount(0);
		await dockPopup(popup, title);
		await expect(
			page.getByRole("heading", { name: title, exact: true }),
		).toBeVisible();
	}
});

test("closing a module window docks it; removing a detached module closes it", async ({
	page,
}) => {
	await openDashboard(page);
	const openGraph = () =>
		Promise.all([
			page.waitForEvent("popup"),
			page.getByRole("button", { name: "Pop out Time series graph 1" }).click(),
		]);
	const [first] = await openGraph();
	await first.close();
	await expect(
		page.getByRole("heading", { name: "Time series graph 1" }),
	).toBeVisible();
	const [second] = await openGraph();
	await openMenu(page);
	const closed = second.waitForEvent("close");
	await page
		.getByRole("list", { name: "Dashboard modules" })
		.getByRole("button", { name: "Remove Time series graph 1" })
		.click();
	await closed;
	await expect(
		page.getByRole("heading", { name: "Time series graph 1" }),
	).toHaveCount(0);
});

test("viewers can edit live layouts while operational controls remain unavailable", async ({
	page,
}) => {
	await openDashboard(page, "viewer");
	const bar = page.getByRole("region", { name: "Status bar" });
	await expect(bar).toContainText("Stand: Unknown");
	await expect(page.getByRole("button", { name: /^Pop out / })).toHaveCount(
		labels.length,
	);
	await expect(
		page.getByRole("button", {
			name: "Remove Time series graph 1",
			exact: true,
		}),
	).toBeEnabled();
	await openMenu(page);
	await expect(page.getByRole("button", { name: /Lock layout/ })).toBeVisible();
	await expect(
		page.getByRole("button", { name: "Viewer management" }),
	).toHaveCount(0);
	await expect(
		page.getByRole("button", { name: "Open connection screen" }),
	).toHaveCount(0);
	await expect(
		page.getByText(/operator commands are unavailable/),
	).toBeVisible();
	await expect(
		page.getByRole("button", { name: /^(Open|Close|Safe|Checkout|Fire)$/i }),
	).toHaveCount(0);
});

test("viewer layouts are saved locally without changing operator layouts", async ({
	page,
}) => {
	let role = "operator";
	await page.route("**/api/client-role", (route) =>
		route.fulfill({ json: { role } }),
	);
	await page.route("**/api/configs", (route) => route.fulfill({ json: [] }));
	await page.routeWebSocket("ws://127.0.0.1:9090/stream/ws", () => {});
	await page.goto("/");
	await page.getByRole("button", { name: "Open demo mode" }).click();
	await openMenu(page);
	await page.getByLabel("Configuration name").fill("Operator layout");
	await page.getByRole("button", { name: "Save", exact: true }).click();
	await page.getByRole("button", { name: /Dock at top/ }).click();

	role = "viewer";
	await page.reload();
	await expect(page.getByRole("region", { name: "Status bar" })).toBeVisible();
	const bar = page.getByRole("region", { name: "Status bar" });
	await expect(bar).toHaveAttribute("data-position", "bottom");
	const graph = page.getByRole("heading", {
		name: "Time series graph 1",
		exact: true,
	});
	await openMenu(page);
	await expect(page.getByText("Operator layout", { exact: true })).toHaveCount(
		0,
	);
	await page.getByLabel("Configuration name").fill("Viewer layout");
	await page.getByRole("button", { name: "Save", exact: true }).click();
	await page
		.getByRole("list", { name: "Dashboard modules" })
		.getByRole("button", { name: "Remove Time series graph 1", exact: true })
		.click();
	await expect(graph).toHaveCount(0);
	await page.getByRole("button", { name: "Load", exact: true }).click();
	await expect(graph).toBeVisible();
	await page
		.getByRole("button", { name: "Remove Time series graph 1", exact: true })
		.click();
	await page.reload();
	await expect(page.getByRole("region", { name: "Status bar" })).toBeVisible();
	await expect(graph).toHaveCount(0);
	await openMenu(page);
	await expect(page.getByRole("button", { name: /Lock layout/ })).toBeVisible();
	await expect(page.getByText("Viewer layout", { exact: true })).toBeVisible();
	await page
		.getByRole("button", { name: "+ Time series graph", exact: true })
		.click();
	await expect(graph).toBeVisible();

	role = "operator";
	await page.reload();
	await page.getByRole("button", { name: "Open live dashboard" }).click();
	await expect(bar).toHaveAttribute("data-position", "top");
	await expect(graph).toBeVisible();
	await openMenu(page);
	await expect(
		page.getByText("Operator layout", { exact: true }),
	).toBeVisible();
	await expect(page.getByText("Viewer layout", { exact: true })).toHaveCount(0);
});

test("blocked popups leave the original module available", async ({ page }) => {
	await page.addInitScript(() => {
		window.open = () => null;
	});
	await openDashboard(page);
	await page
		.getByRole("button", { name: "Pop out Operator event log" })
		.click();
	await expect(page.getByRole("alert")).toContainText(
		"Could not open module window",
	);
	await expect(
		page.getByRole("heading", { name: "Operator event log" }),
	).toBeVisible();
});

test("module X is visible while locked and removes docked or detached modules when unlocked", async ({
	page,
}) => {
	await openDashboard(page);
	const removeGraph = page.getByRole("button", {
		name: "Remove Time series graph 1",
		exact: true,
	});
	await expect(removeGraph).toBeVisible();
	await expect(removeGraph).toBeEnabled();
	await openMenu(page);
	await page.getByRole("button", { name: /Lock layout/ }).click();
	await expect(removeGraph).toBeDisabled();
	await openMenu(page);
	await page.getByRole("button", { name: /Edit layout/ }).click();
	await expect(removeGraph).toBeEnabled();
	await removeGraph.click();
	await expect(
		page.getByRole("heading", { name: "Time series graph 1" }),
	).toHaveCount(0);

	const [popup] = await Promise.all([
		page.waitForEvent("popup"),
		page.getByRole("button", { name: "Pop out Operator event log" }).click(),
	]);
	await popup.keyboard.press("Shift+H");
	const closed = popup.waitForEvent("close");
	await popup
		.getByRole("button", { name: "Remove Operator event log", exact: true })
		.click();
	await closed;
	await expect(
		page.getByRole("heading", { name: "Operator event log" }),
	).toHaveCount(0);
});

test("detached headers are hidden by default and restored only by shortcut", async ({
	page,
}) => {
	await openDashboard(page);
	const [popup] = await Promise.all([
		page.waitForEvent("popup"),
		page.getByRole("button", { name: "Pop out Operator event log" }).click(),
	]);
	const heading = popup.getByRole("heading", {
		name: "Operator event log",
		exact: true,
	});
	await expect(heading).toHaveCount(0);
	await expect(popup.getByText("Live monitoring", { exact: true })).toHaveCount(
		0,
	);
	await expect(
		popup.getByRole("button", {
			name: /Show header|Hide module header|Fullscreen/i,
		}),
	).toHaveCount(0);
	await popup.getByRole("textbox").press("Shift+H");
	await expect(heading).toHaveCount(0);
	await popup.getByRole("textbox").blur();
	await popup.keyboard.press("Shift+H");
	await expect(heading).toBeVisible();
	await expect(
		popup.getByRole("button", {
			name: /Show header|Hide module header|Fullscreen/i,
		}),
	).toHaveCount(0);
	await popup.keyboard.press("Shift+H");
	await expect(heading).toHaveCount(0);
	await popup.close();
	await expect(
		page.getByRole("heading", { name: "Operator event log", exact: true }),
	).toBeVisible();
});

test("detached windows survive dashboard fullscreen and can be brought forward", async ({
	page,
}) => {
	await openDashboard(page);
	const [existing] = await Promise.all([
		page.waitForEvent("popup"),
		page.getByRole("button", { name: "Pop out Operator event log" }).click(),
	]);
	await expect(existing.getByRole("textbox")).toBeVisible();
	await openMenu(page);
	await page.getByRole("button", { name: "Full screen", exact: true }).click();
	await expect
		.poll(() => page.evaluate(() => Boolean(document.fullscreenElement)))
		.toBe(true);
	expect(existing.isClosed()).toBe(false);
	await expect(existing.getByRole("textbox")).toBeVisible();
	const [popup] = await Promise.all([
		page.waitForEvent("popup"),
		page.getByRole("button", { name: "Pop out Time series graph 1" }).click(),
	]);
	await expect(
		page.getByRole("button", { name: "Show Time series graph 1 window" }),
	).toBeVisible();
	// Check the focus request, not OS window stacking, which a headless test cannot verify.
	await popup.evaluate(() => {
		window.focus = () => {
			document.body.dataset.focusRequested = "true";
		};
	});
	await page
		.getByRole("button", { name: "Show Time series graph 1 window" })
		.click();
	await expect(popup.locator("body")).toHaveAttribute(
		"data-focus-requested",
		"true",
	);
	await popup.keyboard.press("Shift+H");
	await expect(
		popup.getByRole("heading", { name: "Time series graph 1" }),
	).toBeVisible();
	await popup.close();
	await existing.close();
	await expect(
		page.getByRole("heading", { name: "Time series graph 1" }),
	).toBeVisible();
	await expect(
		page.getByRole("heading", { name: "Operator event log" }),
	).toBeVisible();
});

test("dragging a detached header does not edit docked geometry", async ({
	page,
}) => {
	await openDashboard(page);
	const readLayout = () =>
		page.evaluate(() => localStorage.getItem("river-dash-layout-v1"));
	const before = await readLayout();
	const [popup] = await Promise.all([
		page.waitForEvent("popup"),
		page.getByRole("button", { name: "Pop out Operator event log" }).click(),
	]);
	await popup.keyboard.press("Shift+H");
	const heading = popup.getByRole("heading", {
		name: "Operator event log",
		exact: true,
	});
	await expect(heading).toBeVisible();
	const rect = await heading.boundingBox();
	if (!rect) throw new Error("Detached header has no bounds");
	await popup.mouse.move(rect.x + 5, rect.y + 5);
	await popup.mouse.down();
	await popup.mouse.move(rect.x + 55, rect.y + 35, { steps: 5 });
	await popup.mouse.up();
	await popup.close();
	await expect(
		page.getByRole("heading", { name: "Operator event log", exact: true }),
	).toBeVisible();
	expect(await readLayout()).toBe(before);
});

test("graph settings preserve axis validation and trace add/remove behavior", async ({
	page,
}) => {
	await openDashboard(page, "operator", "/?telemetrySource=demo");
	await page.getByRole("button", { name: "Settings", exact: true }).click();
	const settings = page.getByRole("complementary", { name: "Graph settings" });
	await expect(settings).toBeVisible();
	await expect(
		settings.getByRole("button", { name: "Pause X-axis" }),
	).toBeEnabled();
	await settings.getByRole("button", { name: "Pause X-axis" }).click();
	await expect(
		settings.getByRole("button", { name: "Resume live X-axis" }),
	).toBeVisible();
	await settings.getByRole("button", { name: "Resume live X-axis" }).click();

	const windowInput = settings.getByLabel("Time window (seconds)");
	await windowInput.fill("120");
	await windowInput.press("Enter");
	await settings.getByRole("button", { name: "Reset view" }).click();
	await expect(settings.getByLabel("Time window (seconds)")).toHaveValue("60");

	await settings.getByLabel("Y minimum").fill("10");
	await settings.getByLabel("Y maximum").fill("0");
	await settings.getByRole("button", { name: "Apply limits" }).click();
	await expect(settings.getByRole("alert")).toHaveText(
		"Enter a Y minimum smaller than its maximum.",
	);

	await settings
		.getByRole("button", { name: "Auto-fit Y (include zero)" })
		.click();
	await expect(settings.getByRole("alert")).toHaveCount(0);

	const unconfiguredLines = settings.getByRole("button", {
		name: "Remove GDT line",
	});
	const initialUnconfiguredCount = await unconfiguredLines.count();
	await settings.getByRole("button", { name: "Add GDT topic" }).click();
	await expect(unconfiguredLines).toHaveCount(initialUnconfiguredCount + 1);
	const newTraceRow = unconfiguredLines.last().locator("xpath=..");
	await newTraceRow.getByRole("button", { name: /GDT field/ }).click();
	const topicDialog = page.getByRole("dialog", { name: "Select GDT field" });
	await topicDialog.getByLabel("Topic name").fill("Demo/GraphEditorTestTopic");
	await expect(topicDialog.getByLabel("Enter a manual schema")).toBeChecked();
	await topicDialog.locator("select").last().selectOption({ label: "Value" });
	await topicDialog.getByRole("button", { name: "Save" }).click();
	const configuredTraceRow = settings
		.locator('[class*="gdtMeasurementRow"]')
		.filter({ hasText: "Demo/GraphEditorTestTopic" })
		.first();
	await expect(
		configuredTraceRow.getByRole("button", {
			name: /GDT field Demo\/GraphEditorTestTopic/,
		}),
	).toBeVisible();
	await configuredTraceRow.getByLabel("Color").fill("#aabbcc");
	await configuredTraceRow.getByLabel("Line").selectOption("dash");
	await expect(configuredTraceRow.getByLabel("Color")).toHaveValue("#aabbcc");
	await expect(configuredTraceRow.getByLabel("Line")).toHaveValue("dash");
	await configuredTraceRow
		.getByRole("button", { name: /Remove Demo\/GraphEditorTestTopic/ })
		.click();
	await expect(unconfiguredLines).toHaveCount(initialUnconfiguredCount);
	await settings.getByRole("button", { name: "Close graph settings" }).click();

	await openMenu(page);
	await page
		.getByRole("button", { name: "+ Time series graph", exact: true })
		.click();
	const settingsButtons = page.getByRole("button", {
		name: "Settings",
		exact: true,
	});
	await expect(settingsButtons).toHaveCount(2);
	for (const [index, seconds] of [120, 300].entries()) {
		await settingsButtons.nth(index).click();
		const graphSettings = page.getByRole("complementary", {
			name: "Graph settings",
		});
		const windowInput = graphSettings.getByLabel("Time window (seconds)");
		await windowInput.fill(String(seconds));
		await windowInput.press("Enter");
		await graphSettings
			.getByRole("button", { name: "Close graph settings" })
			.click();
	}

	await openMenu(page);
	const menu = page.getByRole("dialog", { name: "Console menu" });
	await menu.getByLabel("Configuration name").fill("Graph settings test");
	await menu.getByRole("button", { name: "Save", exact: true }).click();
	await expect(
		menu.getByText("Graph settings test", { exact: true }),
	).toBeVisible();
	await page
		.getByRole("button", { name: "Toggle console menu (Shift+M)" })
		.click();

	await settingsButtons.first().click();
	const firstGraphSettings = page.getByRole("complementary", {
		name: "Graph settings",
	});
	const firstWindowInput = firstGraphSettings.getByLabel(
		"Time window (seconds)",
	);
	await firstWindowInput.fill("60");
	await firstWindowInput.press("Enter");
	await firstGraphSettings
		.getByRole("button", { name: "Close graph settings" })
		.click();
	await openMenu(page);
	await page
		.getByRole("dialog", { name: "Console menu" })
		.getByRole("button", { name: "Load", exact: true })
		.click();
	for (const [index, seconds] of [120, 300].entries()) {
		await settingsButtons.nth(index).click();
		const graphSettings = page.getByRole("complementary", {
			name: "Graph settings",
		});
		await expect(graphSettings.getByLabel("Time window (seconds)")).toHaveValue(
			String(seconds),
		);
		await graphSettings
			.getByRole("button", { name: "Close graph settings" })
			.click();
	}

	await page.reload();
	await page.getByRole("button", { name: "Open demo mode" }).click();
	await expect(settingsButtons).toHaveCount(2);
	for (const [index, seconds] of [120, 300].entries()) {
		await settingsButtons.nth(index).click();
		const graphSettings = page.getByRole("complementary", {
			name: "Graph settings",
		});
		await expect(graphSettings.getByLabel("Time window (seconds)")).toHaveValue(
			String(seconds),
		);
		await graphSettings
			.getByRole("button", { name: "Close graph settings" })
			.click();
	}
});
