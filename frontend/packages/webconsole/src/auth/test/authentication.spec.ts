import { expect, test, type Page } from "@playwright/test";
import { ACCESS_ROLE, type AccessRole_t } from "../accessRole";
import {
	COMMAND_ALIVE_TOPIC,
	STREAM_ALIVE_TOPIC,
} from "../../protocol/nileTopics";

async function mockAccess(
	page: Page,
	role: AccessRole_t,
	authenticated = true,
) {
	await page.route("**/api/client-role", (route) =>
		route.fulfill({ json: { role } }),
	);
	await page.route("**/api/configs", (route) =>
		authenticated
			? route.fulfill({ json: [] })
			: route.fulfill({ status: 401 }),
	);
}

test("authenticated viewers bypass operator connection setup", async ({
	page,
}) => {
	await mockAccess(page, ACCESS_ROLE.Viewer);
	await page.goto("/?experimentalStream=0");
	await expect(page.getByRole("region", { name: "Status bar" })).toBeVisible();
	await expect(
		page.getByRole("heading", { name: "Connect to NILE" }),
	).toHaveCount(0);
	await page
		.getByRole("button", { name: "Toggle console menu (Shift+M)" })
		.click();
	await expect(
		page.getByRole("button", { name: "Open connection screen" }),
	).toHaveCount(0);
});

test("viewer login retains the shared entry screen and password visibility control", async ({
	page,
}) => {
	await mockAccess(page, ACCESS_ROLE.Viewer, false);
	await page.goto("/?experimentalStream=0");
	await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
	await page.getByLabel("Password", { exact: true }).fill("test-password");
	await page.getByRole("button", { name: "Show password" }).click();
	await expect(page.getByLabel("Password", { exact: true })).toHaveAttribute(
		"type",
		"text",
	);
	await expect(
		page.getByRole("heading", { name: "Connect to NILE" }),
	).toHaveCount(0);
});

test("viewer ignores a saved demo selection and observes the stream without publishing topics", async ({
	page,
}) => {
	await mockAccess(page, ACCESS_ROLE.Viewer);
	await page.addInitScript(() =>
		sessionStorage.setItem("riverdash:provider-after-reload", "demo"),
	);
	const outgoing: unknown[] = [];
	await page.routeWebSocket("ws://127.0.0.1:9090/stream/ws", (socket) => {
		socket.onMessage((message) => outgoing.push(message));
		for (const name of [STREAM_ALIVE_TOPIC, COMMAND_ALIVE_TOPIC]) {
			socket.send(
				JSON.stringify({
					name,
					type: "D",
					data: { name, mode: "R", type: "U32", declaration: {} },
				}),
			);
			socket.send(
				JSON.stringify({
					name,
					type: "U",
					data: { data: { int: 1 }, ts: "1" },
				}),
			);
		}
	});
	await page.goto("/?telemetrySource=demo");
	const bar = page.getByRole("region", { name: "Status bar" });
	await expect(bar).toContainText("Stand: Connected");
	await expect(
		page.getByRole("heading", { name: "Connect to NILE" }),
	).toHaveCount(0);
	await expect(
		page.getByText(/operator commands are unavailable/),
	).toBeVisible();
	await expect(
		page.getByRole("button", {
			name: /^(Connect|Open|Close|Safe|Checkout|Fire)$/i,
		}),
	).toHaveCount(0);
	await expect(
		page.getByRole("button", {
			name: "Remove Time series graph 1",
			exact: true,
		}),
	).toBeEnabled();
	await page
		.getByRole("button", { name: "Toggle console menu (Shift+M)" })
		.click();
	await expect(
		page.getByRole("button", { name: "Open connection screen" }),
	).toHaveCount(0);
	await expect(
		page.getByRole("button", { name: "Open demo mode" }),
	).toHaveCount(0);
	expect(
		await page.evaluate(() =>
			sessionStorage.getItem("riverdash:provider-after-reload"),
		),
	).toBeNull();
	expect(outgoing).toEqual([]);
});

test("viewer sign-in enters the dashboard and sign-out returns to login", async ({
	page,
}) => {
	let authenticated = false;
	await page.route("**/api/client-role", (route) =>
		route.fulfill({ json: { role: ACCESS_ROLE.Viewer } }),
	);
	await page.route("**/api/configs", (route) =>
		authenticated
			? route.fulfill({ json: [] })
			: route.fulfill({ status: 401 }),
	);
	await page.route("**/api/login", (route) => {
		authenticated = true;
		return route.fulfill({ status: 204 });
	});
	await page.route("**/api/logout", (route) => {
		authenticated = false;
		return route.fulfill({ status: 204 });
	});
	await page.goto("/?experimentalStream=0");
	await page.getByLabel("Username", { exact: true }).fill("viewer");
	await page.getByLabel("Password", { exact: true }).fill("test-password");
	await page.getByRole("button", { name: "Sign in" }).click();
	await expect(page.getByRole("region", { name: "Status bar" })).toBeVisible();
	await expect(
		page.getByRole("heading", { name: "Connect to NILE" }),
	).toHaveCount(0);
	await page
		.getByRole("button", { name: "Toggle console menu (Shift+M)" })
		.click();
	await page.getByRole("button", { name: "Sign out" }).click();
	await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
	await expect(page.getByRole("region", { name: "Status bar" })).toHaveCount(0);
});
