import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
	chmodSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	readdirSync,
	rmSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test, type TestContext } from "node:test";
import {
	cloudflaredRelease,
	ensureCloudflared,
	installCloudflaredRelease,
} from "../cloudflaredBinary.js";

function temporaryRoot(t: TestContext): string {
	const root = mkdtempSync(join(tmpdir(), "river-dash-cloudflared-"));
	t.after(() => rmSync(root, { recursive: true, force: true }));
	return root;
}

function localExecutable(path: string): string {
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(path, "test fixture", { mode: 0o700 });
	return path;
}

function webconsoleRoot(root: string): string {
	const path = join(root, "frontend", "packages", "webconsole");
	mkdirSync(path, { recursive: true });
	return path;
}

const digest = (bytes: Buffer) =>
	createHash("sha256").update(bytes).digest("hex");
const mockDownload =
	(bytes: Buffer): typeof fetch =>
	async () =>
		new Response(new Uint8Array(bytes));

test("selects distinct pinned macOS assets and preserves the Windows release", () => {
	const arm = cloudflaredRelease("darwin", "arm64")!;
	const intel = cloudflaredRelease("darwin", "x64")!;
	assert.equal(arm.filename, "cloudflared-darwin-arm64.tgz");
	assert.equal(intel.filename, "cloudflared-darwin-amd64.tgz");
	assert.equal(arm.format, "tgz");
	assert.notEqual(arm.cacheName, intel.cacheName);
	assert.notEqual(arm.sha256, intel.sha256);
	assert.match(arm.sha256, /^[a-f0-9]{64}$/);
	assert.match(intel.sha256, /^[a-f0-9]{64}$/);
	assert.equal(
		cloudflaredRelease("win32", "x64")?.cacheName,
		"cloudflared.exe",
	);
	assert.equal(cloudflaredRelease("linux", "arm"), undefined);
});

test("Windows ARM64 uses the official x64 release through Windows 11 emulation", () => {
	const x64 = cloudflaredRelease("win32", "x64")!;
	const arm64 = cloudflaredRelease("win32", "arm64")!;
	assert.equal(x64.filename, "cloudflared-windows-amd64.exe");
	assert.deepEqual(arm64, x64);
	assert.equal(cloudflaredRelease("win32", "arm"), undefined);
});

test("selects native Linux assets and separates their caches by architecture and version", () => {
	const x64 = cloudflaredRelease("linux", "x64")!;
	const arm64 = cloudflaredRelease("linux", "arm64")!;
	assert.equal(x64.filename, "cloudflared-linux-amd64");
	assert.equal(arm64.filename, "cloudflared-linux-arm64");
	assert.equal(x64.format, "binary");
	assert.equal(arm64.format, "binary");
	assert.equal(x64.cacheName, "cloudflared-linux-amd64-2026.10.7");
	assert.equal(arm64.cacheName, "cloudflared-linux-arm64-2026.10.7");
	assert.match(x64.sha256, /^[a-f0-9]{64}$/);
	assert.match(arm64.sha256, /^[a-f0-9]{64}$/);
	assert.notEqual(x64.sha256, arm64.sha256);
	assert.equal(cloudflaredRelease("linux", "ia32"), undefined);
});

test("verifies and caches Linux executables with execute permission", async (t) => {
	const web = webconsoleRoot(temporaryRoot(t));
	for (const arch of ["x64", "arm64"] as const) {
		const asset = cloudflaredRelease("linux", arch)!;
		const output = join(web, ".river-dash-state", "bin", asset.cacheName);
		const bytes = Buffer.from(`fixture executable for ${arch}`);
		const download: typeof fetch = async (url) => {
			assert.equal(
				String(url),
				`https://github.com/cloudflare/cloudflared/releases/download/2026.10.7/${asset.filename}`,
			);
			return new Response(new Uint8Array(bytes));
		};
		await assert.rejects(
			installCloudflaredRelease(output, asset, download),
			/SHA-256/,
		);
		assert.equal(existsSync(output), false);
		await installCloudflaredRelease(
			output,
			{ ...asset, sha256: digest(bytes) },
			download,
		);
		assert.deepEqual(readFileSync(output), bytes);
		if (process.platform !== "win32") {
			assert.equal(statSync(output).mode & 0o700, 0o700);
		}
		assert.equal(
			await ensureCloudflared(web, {
				platform: "linux",
				arch,
				env: { PATH: "" },
			}),
			output,
		);
	}
});

test("explicit paths take priority and invalid overrides fail without downloading", async (t) => {
	const root = temporaryRoot(t);
	const web = webconsoleRoot(root);
	const binary = localExecutable(join(web, "custom", "cloudflared"));
	const host = {
		platform: process.platform,
		arch: process.arch,
		env: { RIVER_DASH_CLOUDFLARED_PATH: "custom/cloudflared" },
	};
	assert.equal(await ensureCloudflared(web, host), binary);
	host.env.RIVER_DASH_CLOUDFLARED_PATH = "missing";
	await assert.rejects(
		ensureCloudflared(web, host),
		/missing or not executable/,
	);
});

test("reuses a repository binary or an installed PATH binary", async (t) => {
	const root = temporaryRoot(t);
	const web = webconsoleRoot(root);
	const name = process.platform === "win32" ? "cloudflared.exe" : "cloudflared";
	const tools = localExecutable(join(root, "tools", name));
	const bin = join(root, "installed bin");
	const installed = localExecutable(join(bin, name));
	const host = {
		platform: process.platform,
		arch: process.arch,
		env: { PATH: bin },
	};
	assert.equal(await ensureCloudflared(web, host), tools);
	rmSync(tools);
	assert.equal(await ensureCloudflared(web, host), installed);
});

test(
	"rejects non-executable POSIX overrides and reports missing installations",
	{ skip: process.platform === "win32" },
	async (t) => {
		const root = temporaryRoot(t);
		const web = webconsoleRoot(root);
		const binary = localExecutable(join(root, "cloudflared"));
		chmodSync(binary, 0o600);
		await assert.rejects(
			ensureCloudflared(web, {
				platform: "darwin",
				arch: "arm64",
				env: { RIVER_DASH_CLOUDFLARED_PATH: binary },
			}),
			/not executable/,
		);
		await assert.rejects(
			ensureCloudflared(web, {
				platform: "linux",
				arch: "arm",
				env: { PATH: "" },
			}),
			/not installed for linux\/arm/,
		);
	},
);

test("reuses the existing Windows cache without downloading", async (t) => {
	const web = webconsoleRoot(temporaryRoot(t));
	const cached = localExecutable(
		join(web, ".river-dash-state", "bin", "cloudflared.exe"),
	);
	for (const arch of ["x64", "arm64"] as const) {
		assert.equal(
			await ensureCloudflared(web, {
				platform: "win32",
				arch,
				env: { PATH: "" },
			}),
			cached,
		);
	}
});

test("downloads and verifies the Windows x64 asset selected for ARM64", async (t) => {
	const web = webconsoleRoot(temporaryRoot(t));
	const asset = cloudflaredRelease("win32", "arm64")!;
	const output = join(web, ".river-dash-state", "bin", asset.cacheName);
	const bytes = Buffer.from("fixture executable");
	const download: typeof fetch = async (url) => {
		assert.match(String(url), /\/cloudflared-windows-amd64\.exe$/);
		return new Response(new Uint8Array(bytes));
	};
	await assert.rejects(
		installCloudflaredRelease(output, asset, download),
		/SHA-256/,
	);
	assert.equal(existsSync(output), false);
	assert.equal(
		await installCloudflaredRelease(
			output,
			{ ...asset, sha256: digest(bytes) },
			download,
		),
		output,
	);
	assert.deepEqual(readFileSync(output), bytes);
	assert.equal(
		await ensureCloudflared(web, {
			platform: "win32",
			arch: "arm64",
			env: { PATH: "" },
		}),
		output,
	);
});

test("installs a verified raw executable and rejects a mismatched download", async (t) => {
	const root = temporaryRoot(t);
	const output = join(root, "bin", "cloudflared.exe");
	const bytes = Buffer.from("fixture executable");
	const asset = {
		...cloudflaredRelease("win32", "x64")!,
		sha256: digest(bytes),
	};
	await assert.rejects(
		installCloudflaredRelease(
			output,
			asset,
			mockDownload(Buffer.from("wrong")),
		),
		/SHA-256/,
	);
	assert.equal(existsSync(output), false);
	assert.equal(
		await installCloudflaredRelease(output, asset, mockDownload(bytes)),
		output,
	);
	assert.deepEqual(readFileSync(output), bytes);
	assert.deepEqual(readdirSync(dirname(output)), ["cloudflared.exe"]);
});

test(
	"extracts only the verified macOS executable and grants execute permission",
	{ skip: process.platform === "win32" },
	async (t) => {
		const root = temporaryRoot(t);
		const payload = join(root, "payload");
		const binary = localExecutable(join(payload, "cloudflared"));
		writeFileSync(join(payload, "unrelated.txt"), "not installed");
		const archive = join(root, "fixture.tgz");
		execFileSync("/usr/bin/tar", [
			"-czf",
			archive,
			"-C",
			payload,
			"./cloudflared",
			"unrelated.txt",
		]);
		const bytes = readFileSync(archive);
		for (const arch of ["arm64", "x64"]) {
			const asset = {
				...cloudflaredRelease("darwin", arch)!,
				sha256: digest(bytes),
			};
			const output = join(root, arch, asset.cacheName);
			await installCloudflaredRelease(output, asset, mockDownload(bytes));
			assert.deepEqual(readFileSync(output), readFileSync(binary));
			assert.equal(statSync(output).mode & 0o700, 0o700);
			assert.deepEqual(readdirSync(dirname(output)), [asset.cacheName]);
		}
	},
);

test(
	"a verified archive with no cloudflared member leaves no partial binary",
	{ skip: process.platform === "win32" },
	async (t) => {
		const root = temporaryRoot(t);
		const payload = localExecutable(join(root, "not-cloudflared"));
		const archive = join(root, "invalid.tgz");
		execFileSync("/usr/bin/tar", [
			"-czf",
			archive,
			"-C",
			dirname(payload),
			"not-cloudflared",
		]);
		const bytes = readFileSync(archive);
		const asset = {
			...cloudflaredRelease("darwin", "arm64")!,
			sha256: digest(bytes),
		};
		const output = join(root, "bin", asset.cacheName);
		await assert.rejects(
			installCloudflaredRelease(output, asset, mockDownload(bytes)),
			/exactly one executable/,
		);
		assert.equal(existsSync(output), false);
		assert.deepEqual(readdirSync(dirname(output)), []);
	},
);
