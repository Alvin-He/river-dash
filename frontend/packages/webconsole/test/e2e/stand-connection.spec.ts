import { expect, test, type Page, type WebSocketRoute } from "@playwright/test";
import { ACCESS_ROLE, type AccessRole_t } from "../../src/auth/accessRole";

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

test("operator sees live connection reports before opening the dashboard", async ({
	page,
}) => {
	await mockAccess(page, ACCESS_ROLE.Operator);
	await page.routeWebSocket("ws://127.0.0.1:9090/stream/ws", () => {});
	await page.goto("/?experimentalStream=0");
	const screen = page.getByRole("region", { name: "Connect to NILE" });
	await expect(screen).toBeVisible();
	await expect(screen.getByText("Unknown", { exact: true })).toHaveCount(2);
	await expect(screen.getByRole("textbox")).toHaveCount(2);
	await expect(
		screen.getByRole("textbox", { name: "Telemetry stream address" }),
	).toHaveValue("");
	await expect(
		screen.getByRole("textbox", { name: "Command connection address" }),
	).toHaveValue("");
	await expect(page.getByRole("region", { name: "Status bar" })).toHaveCount(0);
	await screen.getByRole("button", { name: "Open live dashboard" }).click();
	await expect(page.getByRole("region", { name: "Status bar" })).toContainText(
		"Stand: Unknown",
	);
	await page
		.getByRole("button", { name: "Toggle console menu (Shift+M)" })
		.click();
	await page.getByRole("button", { name: "Open connection screen" }).click();
	await expect(
		page.getByRole("region", { name: "Connect to NILE" }),
	).toBeVisible();
});

test("connection screen reflects retained stand reports and clears them on disconnect", async ({
	page,
}) => {
	await mockAccess(page, ACCESS_ROLE.Operator);
	let firstSocket: WebSocketRoute | undefined;
	const outgoing: unknown[] = [];
	await page.routeWebSocket("ws://127.0.0.1:9090/stream/ws", (socket) => {
		socket.onMessage((message) => outgoing.push(message));
		if (firstSocket) return;
		firstSocket = socket;
		for (const [name, type, data] of [
			["nile_stand_stream_addr", "Message", { str: "127.0.0.1:8369" }],
			["nile_stand_command_addr", "Message", { str: "127.0.0.1:8370" }],
			["nile_stand_stream_alive", "U32", { int: 1 }],
			["nile_stand_command_alive", "U32", { int: 0 }],
		] as const) {
			socket.send(
				JSON.stringify({
					name,
					type: "D",
					data: {
						name,
						mode: name.endsWith("_addr") ? "RWM" : "R",
						type,
						declaration: {},
					},
				}),
			);
			socket.send(JSON.stringify({ name, type: "U", data: { data, ts: "1" } }));
		}
	});
	await page.goto("/");
	const screen = page.getByRole("region", { name: "Connect to NILE" });
	await expect(
		screen.getByRole("textbox", { name: "Telemetry stream address" }),
	).toHaveValue("127.0.0.1:8369");
	await expect(
		screen.getByRole("textbox", { name: "Command connection address" }),
	).toHaveValue("127.0.0.1:8370");
	await expect(screen.getByText("Connected", { exact: true })).toBeVisible();
	await expect(
		screen.getByText("Not Connected", { exact: true }),
	).toBeVisible();
	await firstSocket!.close();
	await expect(screen.getByText("Unknown", { exact: true })).toHaveCount(2);
	expect(outgoing).toEqual([]);
});

test("demo and live provider selection each start from a clean page load", async ({
	page,
}) => {
	await mockAccess(page, ACCESS_ROLE.Operator);
	await page.routeWebSocket("ws://127.0.0.1:9090/stream/ws", () => {});
	await page.goto("/?experimentalStream=0");
	await page.getByRole("button", { name: "Open demo mode" }).click();
	await expect(page.getByRole("region", { name: "Status bar" })).toContainText(
		"Stand: Simulation",
	);
	await expect(
		page.getByRole("heading", { name: "Connect to NILE" }),
	).toHaveCount(0);
	await page.reload();
	const screen = page.getByRole("region", { name: "Connect to NILE" });
	await expect(screen).toBeVisible();
	await screen.getByRole("button", { name: "Open live dashboard" }).click();
	await expect(page.getByRole("region", { name: "Status bar" })).toContainText(
		"Stand: Unknown",
	);
});

test("operator validates and submits addresses without claiming a new connection", async ({
	page,
}) => {
	await mockAccess(page, ACCESS_ROLE.Operator);
	const outgoing: unknown[] = [];
	await page.routeWebSocket("ws://127.0.0.1:9090/stream/ws", (socket) => {
		socket.onMessage((message) => outgoing.push(JSON.parse(String(message))));
		for (const [name, type, data] of [
			["nile_stand_stream_addr", "Message", { str: "127.0.0.1:8369" }],
			["nile_stand_stream_alive", "U32", { int: 1 }],
		] as const) {
			socket.send(
				JSON.stringify({
					name,
					type: "D",
					data: {
						name,
						mode: name.endsWith("_addr") ? "RWM" : "R",
						type,
						declaration: {},
					},
				}),
			);
			socket.send(JSON.stringify({ name, type: "U", data: { data, ts: "1" } }));
		}
	});
	await page.goto("/");
	const endpoint = page.getByRole("region", {
		name: "Telemetry stream connection",
	});
	const input = endpoint.getByRole("textbox");
	await expect(input).toHaveValue("127.0.0.1:8369");
	await input.fill("localhost:0");
	await endpoint.getByRole("button", { name: "Connect" }).click();
	await expect(endpoint.getByRole("alert")).toContainText(
		"Port must be between",
	);
	expect(outgoing).toEqual([]);
	await input.fill("stand.local:8369");
	await endpoint.getByRole("button", { name: "Connect" }).click();
	await expect(endpoint.getByRole("status")).toContainText("Address submitted");
	await expect(
		endpoint.getByText("Reported address: 127.0.0.1:8369"),
	).toBeVisible();
	await expect.poll(() => outgoing.length).toBe(1);
	expect(outgoing[0]).toMatchObject({
		name: "nile_stand_stream_addr",
		type: "U",
		data: { data: { str: "stand.local:8369" } },
	});
});
