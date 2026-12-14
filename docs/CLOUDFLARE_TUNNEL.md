# Optional remote viewing with Cloudflare Quick Tunnel

The Rust backend and local operator dashboard operate independently of
Cloudflare. Remote viewing is **disabled by default** and can be switched on
or off from the local **Viewer management** menu. Only temporary links are supported; permanent custom domains and
named tunnel tokens are not configured.

## Supported hosting systems

| Host                         | Setup                                                      |
| ---------------------------- | ---------------------------------------------------------- |
| macOS (Apple Silicon, arm64) | Existing installation or automatic download                |
| macOS (Intel, x64)           | Existing installation or automatic download                |
| Windows (Intel/AMD, x64)     | Existing installation or automatic download                |
| Windows 11 (ARM64)           | Existing installation or automatic x64 download (emulated) |
| Linux (Intel/AMD, x64)       | Existing installation or automatic download                |
| Linux (arm64 / aarch64)      | Existing installation or automatic download                |
| Other architectures          | Install the official executable first                      |

The installer selects a release asset using the host Node.js platform and
architecture. On Apple Silicon, use native arm64 Node.js for a native connector.
Windows x64 hosts and Windows 11 ARM64 hosts use the same official x64
connector and cache. The pinned release has no native Windows ARM64 executable;
Windows 11 runs the x64 connector using its built-in emulation. Windows 10 on
ARM does not support x64 emulation and is not covered by this setup. Only the
hosting machine needs `cloudflared`; viewers use a browser.

## Start remote viewing

1. Start the Rust backend on the hosting computer.
2. In `frontend/`, install dependencies for the host OS, build GDT, and start
   the operator dashboard:

   ```sh
   npm install
   npm run build -w @river-dash/global-data-source
   npm run dev -w @river-dash/webconsole
   ```

   Use a native Node.js installation (the project CI uses Node 24) and install
   dependencies on the hosting machine rather than copying `node_modules`
   between platforms or processor architectures. The backend also requires the
   Rust toolchain.

3. Visit **http://127.0.0.1:5173** on the host (never on another device).
4. Open **Viewer management** and create viewer credentials, if needed.
5. Click **Enable** under Remote viewing. River Dash then:
   - Locates an existing cloudflared executable or installs the pinned release
     for a supported host, verifying its SHA-256 digest before installation.
   - Builds a **separate** viewer-only frontend under `.viewer-dist/`.
   - Starts a loopback-only viewer server on **127.0.0.1:4174**.
   - Starts `cloudflared` in the background, connected **only** to that server.
   - Displays the temporary HTTPS URL when the connector registers.
6. Click **Copy link** and send the URL and the viewer's credentials to your
   chosen viewer. Only the host needs cloudflared.

Quick Tunnels require no Cloudflare account, domain, port forwarding, or
separate Cloudflare terminal window.

### macOS: existing installation or manual fallback

The first Enable normally needs no manual Cloudflare installation. River Dash
also recognizes an existing executable on PATH and in the standard Homebrew
locations (`/opt/homebrew/bin` and `/usr/local/bin`), including when an IDE
launches Vite with a reduced PATH.

If automatic installation fails, install the official connector with Homebrew
(if Homebrew is already installed):

```sh
brew install cloudflared
cloudflared --version
```

Then disable and re-enable remote viewing. No `sudo`, Cloudflare account,
launch agent, or system service is required by River Dash. A Mac used as a host
must remain awake and connected for the temporary link to work.

For a custom installation, set the executable path before starting Vite:

```sh
export RIVER_DASH_CLOUDFLARED_PATH="$(command -v cloudflared)"
```

Alternatively, download and unpack the official macOS archive for your
architecture into `river-dash/tools/cloudflared` and grant execute permission
with `chmod +x tools/cloudflared` from the repository root. On Windows, place
`cloudflared-windows-amd64.exe` in `river-dash/tools/cloudflared.exe` or set the
same environment variable to its path in PowerShell:

```powershell
$env:RIVER_DASH_CLOUDFLARED_PATH = "C:\tools\cloudflared.exe"
```

### Linux: existing installation or manual fallback

On 64-bit x86 or ARM Linux, the first Enable normally needs no manual
installation. River Dash downloads the native standalone executable, so no
system package, administrator privileges, or system service is required.
If automatic installation fails, follow the [official Linux installation instructions](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/)
and make `cloudflared` available on PATH. Alternatively, place the official
standalone executable in `tools/cloudflared` and grant execute permission
with `chmod +x tools/cloudflared` from the repository root. The explicit
`RIVER_DASH_CLOUDFLARED_PATH` override also works on Linux.
Other Linux architectures require an existing compatible executable.

### Executable resolution and cache

The manager checks the explicit executable override, repository tools, PATH
(and standard Homebrew directories on macOS), then the local cache. An invalid
explicit override is reported as an error instead of silently falling back.
The automatic installer is pinned to **cloudflared 2026.10.7**. Its Windows and
Linux executables and macOS archives are verified against the corresponding
[GitHub release asset digests](https://github.com/cloudflare/cloudflared/releases/expanded_assets/2026.10.7).
The macOS installer reads only the executable from the verified archive using
macOS's built-in `tar`, sets execute permission, and installs it atomically.
No archive paths are extracted into the repository.

Downloads are cached under `.river-dash-state/bin/` in the webconsole package
(excluded from Git); macOS and Linux filenames include architecture and version.
Existing installations and cached binaries are reused. The managed connector
runs with automatic self-updates disabled; update external installations using
their package manager and update the pinned asset names and hashes together in
`src/auth/tunnel/cloudflaredBinary.ts`. To retry a failed cached installation,
stop remote viewing, delete only the cached connector, and enable again.

## Operator-first behavior

- Viewer account creation and remote-viewing activation are independent.
- Remote access is off on first run. The operator's enable/disable preference
  is stored in `.river-dash-state/remote-viewing.json` and restored when the
  frontend host restarts. Clear that file to reset to off.
- Disabling remote access stops both managed child processes, removes the
  link, and **does not** stop the operator dashboard or Rust backend.
- If building, downloading, or connecting fails, Viewer management shows an
  error. **The operator still has local access.** Disable and re-enable to retry.
- The public URL changes whenever you start a new Quick Tunnel. It stops
  working when Cloudflare exits or the host is off.
- The viewer endpoint always assigns `viewer`, even for requests made from
  127.0.0.1 through cloudflared. It only proxies login/logout and authenticated
  read-only configuration requests. Operator-only account creation, writes,
  and management endpoints never reach the Rust backend via this gateway.
- A public tunnel does **not** enable live stand telemetry. GDT's current
  read-only WebSocket is restricted to local operator pages; viewer-side live
  monitoring remains unavailable. Demo data, when selected, is browser-local.
- The frontend manager is part of the Vite **development/preview host**. A
  static-only deployment cannot start an executable or provide management APIs;
  a future deployment needs a compatible server-side host.

## Security and deployment notes

- Keep the Rust backend's **port 9090 inaccessible** to viewers. Its HTTP
  interface includes configuration and account-write endpoints. The frontend's viewer proxy does not protect
  users who can connect directly to port 9090.
- Keep the Cloudflare endpoint pointed ONLY to the viewer port **4174**.
  Do not expose the operator port 5173 or backend port 9090.
- The management API (`/api/remote-access`) is available only from the local
  operator address, with same-origin request checks; viewer requests are denied.
- Quick Tunnels are for development/testing and have no uptime guarantee.
  They currently **do not support Server-Sent Events**, so future synchronized
  live data would need a supported transport or deployment method.
- Only enable a public link when you're ready for viewers to sign in. Anyone
  with the link can reach the login page and static dashboard assets.
- Do not put a Cloudflare tunnel token or passwords in browser code. Quick
  Tunnels use no account token, so River Dash stores none.
- For a production service, revisit authentication, CSRF, session storage,
  backend binding, and more reliable tunnel deployment.

## Troubleshooting

- **Error about cloudflared:** check GitHub access, executable permissions, and
  the host architecture. Use the manual installation or explicit executable
  override above if the download or checksum verification fails.
- **Build failure:** run `npm install` from `frontend/` and check the displayed
  error. The viewer bundle rebuilds on every enable; the operator build is
  untouched.
- **Viewer port occupied:** stop any manually launched `preview:tunnel` on 4174.
- **No link:** check internet access and use Disable/Enable to retry.
- **Viewer gets 401:** create a viewer account in the local operator menu and
  sign in using that account. Viewer sessions are per running gateway process.
- **Cloudflare 502:** the viewer-only server was not reachable; inspect status
  in Viewer management. Don't change the tunnel target to port 5173.
- **Viewer telemetry unavailable:** expected with the current local-only GDT
  transport. A public viewer login does not imply live telemetry access.

## Tests

From `frontend/`, run:

```sh
npm run test:lan-access -w @river-dash/webconsole
```

The suite checks platform selection, executable resolution, archive extraction,
checksum failures, cache reuse, managed child-process cleanup, and viewer gateway
permissions. The download and tunnel fixtures do not contact Cloudflare. On a
Mac, also enable remote viewing from the operator dashboard, sign in through
its generated URL from another device, and disable remote viewing to confirm
the temporary URL stops working. Repeat this smoke test on Windows 11 ARM64
using the official x64 connector; fixture tests verify installer behavior, not
execution under Windows emulation. On Linux x64 and ARM64, run the same
smoke test with a native connector. The installer tests check both Linux
asset selections, checksum rejection, execute permissions, and cache reuse.

Windows on ARM emulation: https://learn.microsoft.com/en-us/windows/arm/apps-on-arm-x86-emulation
Cloudflare docs: https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/
Binary downloads: https://github.com/cloudflare/cloudflared/releases
Cloudflare open-source license: https://github.com/cloudflare/cloudflared/blob/master/LICENSE
