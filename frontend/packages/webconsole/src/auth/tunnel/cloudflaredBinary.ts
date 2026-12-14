/** Resolve or install the executable used by the optional Quick Tunnel. */
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { accessSync, constants, statSync } from "node:fs";
import { mkdir, mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, resolve } from "node:path";
import { promisify } from "node:util";

// Pin the release and the SHA-256 of each GitHub release asset together.
const VERSION = "2026.10.7";
const RELEASE_URL = `https://github.com/cloudflare/cloudflared/releases/download/${VERSION}`;
const MAX_BINARY_BYTES = 128 * 1024 * 1024;
const execFileAsync = promisify(execFile);

/** Supported release asset packaging formats. */
const CLOUDFLARED_FORMAT = {
	Binary: "binary",
	Tgz: "tgz",
} as const;
type CloudflaredFormat_t =
	(typeof CLOUDFLARED_FORMAT)[keyof typeof CLOUDFLARED_FORMAT];

type ReleaseAsset = {
	filename: string;
	sha256: string;
	cacheName: string;
	format: CloudflaredFormat_t;
};

type Host = Pick<NodeJS.Process, "platform" | "arch" | "env">;

/** Handles cloudflared release. */
export function cloudflaredRelease(
	platform: NodeJS.Platform,
	arch: string,
): ReleaseAsset | undefined {
	// The pinned Windows release provides x64; Windows 11 on ARM runs it via emulation.
	if (platform === "win32" && (arch === "x64" || arch === "arm64")) {
		return {
			filename: "cloudflared-windows-amd64.exe",
			sha256:
				"2493dbc168923bb3e59e5e7716f71deced92992eea9acd6e9d74f84ac7751343",
			cacheName: "cloudflared.exe",
			format: CLOUDFLARED_FORMAT.Binary,
		};
	}
	if (arch !== "arm64" && arch !== "x64") return undefined;
	const architecture = arch === "arm64" ? "arm64" : "amd64";
	if (platform === "linux") {
		return {
			filename: `cloudflared-linux-${architecture}`,
			sha256:
				arch === "arm64"
					? "3df43aedc9ff291d1735b5cb576cb97e0b157488796db2e32b28aecabb445775"
					: "1f99fb518b83dec2ba8d870a7cc991d82a77e6196295a3d2754ba17ab9f91872",
			cacheName: `cloudflared-linux-${architecture}-${VERSION}`,
			format: CLOUDFLARED_FORMAT.Binary,
		};
	}
	if (platform !== "darwin") return undefined;
	return {
		filename: `cloudflared-darwin-${architecture}.tgz`,
		sha256:
			arch === "arm64"
				? "3586ccf397e98e5f437e60e7c307ca6ac463e110580503af8bb8e6f9ebf831bd"
				: "02f3edfd87684dd5b705607688e4eb4b323f6e777b81e7b3a85af556aa356848",
		cacheName: `cloudflared-darwin-${architecture}-${VERSION}`,
		format: CLOUDFLARED_FORMAT.Tgz,
	};
}

/** Checks whether executable. */
function isExecutable(path: string, platform: NodeJS.Platform): boolean {
	try {
		if (!statSync(path).isFile()) return false;
		accessSync(path, platform === "win32" ? constants.F_OK : constants.X_OK);
		return true;
	} catch {
		return false;
	}
}

/** Handles installed cloudflared. */
function installedCloudflared(
	webconsoleRoot: string,
	host: Host,
): string | undefined {
	const { platform, env } = host;
	const name = platform === "win32" ? "cloudflared.exe" : "cloudflared";
	const override = env.RIVER_DASH_CLOUDFLARED_PATH;
	if (override) {
		const path = resolve(webconsoleRoot, override);
		if (!isExecutable(path, platform))
			throw new Error(`cloudflared is missing or not executable at ${path}.`);
		return path;
	}

	const tools = resolve(webconsoleRoot, "../../..", "tools");
	const repoNames =
		platform === "win32" ? [name, "cloudflared-windows-amd64.exe"] : [name];
	const candidates = repoNames.map((filename) => resolve(tools, filename));
	const pathEntries = (env.PATH ?? env.Path ?? "").split(
		platform === "win32" ? ";" : ":",
	);
	for (const directory of pathEntries) {
		// Resolve only absolute PATH entries, not the working directory.
		if (isAbsolute(directory)) candidates.push(resolve(directory, name));
	}
	if (platform === "darwin") {
		// GUI-launched IDEs may not inherit the user's Homebrew PATH.
		const brewPrefixes =
			host.arch === "arm64"
				? ["/opt/homebrew/bin", "/usr/local/bin"]
				: ["/usr/local/bin", "/opt/homebrew/bin"];
		for (const directory of brewPrefixes)
			candidates.push(resolve(directory, name));
	}
	return candidates.find((path) => isExecutable(path, platform));
}

/** Handles installation help. */
function installationHelp(platform: NodeJS.Platform): string {
	if (platform === "darwin")
		return "Install with brew install cloudflared, or set RIVER_DASH_CLOUDFLARED_PATH to an official executable.";
	return `Install cloudflared on PATH, place the official executable in tools/${platform === "win32" ? "cloudflared.exe" : "cloudflared"} or set RIVER_DASH_CLOUDFLARED_PATH.`;
}

/** Handles download release. */
async function downloadRelease(
	asset: ReleaseAsset,
	download: typeof fetch,
): Promise<Buffer> {
	const controller = new AbortController();
	const timeout = setTimeout(() => controller.abort(), 120_000);
	try {
		const response = await download(`${RELEASE_URL}/${asset.filename}`, {
			signal: controller.signal,
		});
		if (!response.ok) throw new Error(`Download failed (${response.status}).`);
		const bytes = Buffer.from(await response.arrayBuffer());
		if (bytes.length > MAX_BINARY_BYTES)
			throw new Error("Download exceeds the size limit.");
		return bytes;
	} finally {
		clearTimeout(timeout);
	}
}

/** Extracts mac binary. */
async function extractMacBinary(archive: string): Promise<Buffer> {
	// Read only the executable to stdout; never extract archive paths to disk.
	const { stdout: listing } = await execFileAsync(
		"/usr/bin/tar",
		["-tzf", archive],
		{
			encoding: "utf8",
			maxBuffer: 1024 * 1024,
			timeout: 30_000,
		},
	);
	const members = listing
		.split(/\r?\n/)
		.filter((name) => name === "cloudflared" || name === "./cloudflared");
	if (members.length !== 1)
		throw new Error(
			"The cloudflared archive does not contain exactly one executable.",
		);
	const { stdout } = await execFileAsync(
		"/usr/bin/tar",
		["-xOzf", archive, members[0]],
		{
			encoding: "buffer",
			maxBuffer: MAX_BINARY_BYTES,
			timeout: 30_000,
		},
	);
	if (stdout.length === 0)
		throw new Error("The cloudflared executable is empty.");
	return stdout;
}

/** Verify the downloaded asset before extracting or installing it. */
export async function installCloudflaredRelease(
	output: string,
	asset: ReleaseAsset,
	download: typeof fetch = fetch,
): Promise<string> {
	const bytes = await downloadRelease(asset, download);
	if (createHash("sha256").update(bytes).digest("hex") !== asset.sha256) {
		throw new Error(
			"Downloaded cloudflared failed its SHA-256 check and was not installed.",
		);
	}
	const cacheDir = dirname(output);
	await mkdir(cacheDir, { recursive: true });
	const staging = await mkdtemp(resolve(cacheDir, ".cloudflared-"));
	try {
		let executable = bytes;
		if (asset.format === "tgz") {
			const archive = resolve(staging, "cloudflared.tgz");
			await writeFile(archive, bytes, { mode: 0o600 });
			executable = await extractMacBinary(archive);
		}
		const temporaryBinary = resolve(staging, "cloudflared");
		await writeFile(temporaryBinary, executable, { mode: 0o700 });
		await rename(temporaryBinary, output);
		return output;
	} finally {
		await rm(staging, { recursive: true, force: true });
	}
}

/** Creates cloudflared. */
export async function ensureCloudflared(
	webconsoleRoot: string,
	host: Host = process,
): Promise<string> {
	const installed = installedCloudflared(webconsoleRoot, host);
	if (installed) return installed;
	const asset = cloudflaredRelease(host.platform, host.arch);
	const help = installationHelp(host.platform);
	if (!asset)
		throw new Error(
			`cloudflared is not installed for ${host.platform}/${host.arch}. ${help}`,
		);
	const output = resolve(
		webconsoleRoot,
		".river-dash-state",
		"bin",
		asset.cacheName,
	);
	if (isExecutable(output, host.platform)) return output;
	try {
		return await installCloudflaredRelease(output, asset);
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		throw new Error(
			`Could not install cloudflared ${VERSION}: ${message} ${help}`,
			{ cause: error },
		);
	}
}
