import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
	testDir: ".",
	testMatch: ["test/e2e/**/*.spec.ts", "src/auth/test/**/*.spec.ts"],
	fullyParallel: true,
	use: {
		baseURL: "http://127.0.0.1:4173",
		trace: "retain-on-failure",
	},
	projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
	webServer: {
		command: "npm run dev -- --host 127.0.0.1 --port 4173 --strictPort",
		url: "http://127.0.0.1:4173/controller-test.html",
		// Reload-heavy tests depend on the current source graph and route state.
		// Reusing an older Vite process can leave pages stuck at access checking.
		reuseExistingServer: false,
		timeout: 120_000,
	},
});
