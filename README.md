# River Dash

This is River Dash, a live test and engineering dashboard.

This project is originally designed for Cal Poly Space Systems (CPSS) and
its NILE test stand. We consolidates telemetry, system state, controls and
engineering logs into single configurable and easy to use interface.
Compared to other similar dashboards, we aim to provide better ways for
engineers to give control inputs, to see what's happening with P&ID diagram
support, and finally to streamline dashboard creation with something configurable.

River Dash is currently under active development, checkout [CONTRIBUTING.md](./CONTRIBUTING.md) to get started!

## Requirements

- Node.js compatible with Vite 8 (Node 22.12 or newer) and npm
- Rust 2024 toolchain with stable and nightly toolchains for your platform
- A Unix-like development environment or WSL2 is recommended

To install Node.js follow the instructions at
[https://nodejs.org/en/download](https://nodejs.org/en/download)

Install Rust using the [official instructions](https://rust-lang.org/tools/install/), then install the nightly toolchain with `rustup toolchain install nightly`.

## Using River Dash & Deployment

0. Ensure you are on a Linux/*unix like system or WSL2. Otherwise you might
   not be able to compile and run River Dash. Ensure NodeJS >= 22 and Rust with
   Cargo available. If not, see the [Requirements section](#requirements) for
   installation instructions.

1. Git clone this repository

```bash
    git clone https://github.com/Alvin-He/river-dash.git
```

or the dev branch if you want the most up to date code.

```bash
    git clone https://github.com/Alvin-He/river-dash.git -b dev
```

2. Go to the repository root and run River Dash

```bash
cd ./river-dash
./run
```

The `./run` script starts the backend and frontend development server. Open
<http://localhost:5173/>. The local operator session opens **Connect to NILE**;
configure telemetry and command endpoints there, then choose **Open live
dashboard** or **Open demo mode**. Live mode expects a NILE stand or compatible
simulation to provide telemetry. Demo mode runs locally without stand hardware.

The backend listens on `127.0.0.1:9090`. The default frontend/GDT setup is for
local development. Do not expose the backend port directly to untrusted
networks. For remote viewing, follow the
[Cloudflare Quick Tunnel guide](./docs/CLOUDFLARE_TUNNEL.md)
and its access limitations.

If you wish to run the actual NILE Stand or simulation for NILE Stand, follow
instructions at [NILE Stand](https://github.com/cpspacesystems/nile-stand). Then
pass the NILE Stand Telemetry Stream and Command Stream addresses into River Dash
accordingly in the connection screen.

## Developing River Dash

Run through all the steps in [Using River Dash & Deployment](#using-river-dash--deployment).
Once that is done, you should have the environment setup for River Dash development.

Then go explore the code base and follow the [docs](#documentation) if you encounter anything
you don't understand. If then docs didn't help you, feel free to open an issue with your
question.

For more information on development setup and contribution practices, see
[CONTRIBUTING.md](./CONTRIBUTING.md). To add a dashboard module, see the
[module developer guide](./docs/MODULE_DEVELOPER_GUIDE.md).

## Documentation

- [SRD](./docs/SRD_Template.docx)
- [UI Prototype](https://www.figma.com/design/N2w7BuE5Pob8i7cKS4CPO8/NILE-Dashboard)
- [Customer Initial Spec](./docs/NILE%20Console%20Spec-1.pdf)
- [Dashboard data inputs](./docs/DATA_SOURCES.md)
- [Time-series graph controls](./docs/GRAPH_CONTROLS.md)
- [Telemetry display configuration](./docs/TELEMETRY_CHANNELS.md)
- [Module developer guide](./docs/MODULE_DEVELOPER_GUIDE.md)
- [Dashboard movement and resizing](./docs/MOVING_RESIZING_SWEEP.md)
- [Testing guide](./docs/TESTING.md)
- [Authentication and access modes](./docs/AUTH_DEVELOPMENT.md)
- [Cloudflare Quick Tunnel](./docs/CLOUDFLARE_TUNNEL.md)
- [Release bundle and deployment requirements](./docs/DEPLOYMENT.md)
- [In-depth Architecture Documentation](./docs/ARCHITECTURE.md)
- [TE4 General Architecture](./docs/TE4_%20Design%20and%20Architecture.pdf)
- [Webconsole README](./frontend/packages/webconsole/README.md)
- [Global Data Table README](./frontend/packages/global_data_source/README.md)

## Tests

From `frontend/`, install the committed dependency set and the Playwright
Chromium browser, then run the frontend checks and JavaScript/TypeScript suite:

```sh
npm ci
npm run check
npx playwright install chromium
npm test
```

The root npm test command runs the GDT package, webconsole unit/system/layout,
Playwright UI, and LAN-access suites. Run Rust backend tests separately:

```sh
cd ../backend
cargo +nightly build --locked
cargo +nightly test --locked
```

See the [testing guide](./docs/TESTING.md) for suite details and limitations.
