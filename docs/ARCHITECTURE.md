# River Dash Architecture

River Dash is a browser dashboard for NILE test stand telemetry and controls. The UI is a React/TypeScript app, the backend is a Rust/Axum service, and a shared Global Data Table (GDT) package handles typed topics and browser streaming.

For general architecture diagrams and how parts of the programs connect together, see [Diagrams.md](./diagrams/Diagrams.md).

## Repository map

| Path                                                                              | Contents                                                             |
| --------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| [frontend/](../frontend/)                                                         | npm workspaces, lockfile, and frontend build/test/lint scripts       |
| [frontend/packages/webconsole/](../frontend/packages/webconsole/)                 | React UI, dashboard modules, data/controller code, and browser tests |
| [frontend/packages/global_data_source/](../frontend/packages/global_data_source/) | Typed topic table, serialization, and WebSocket transport            |
| [frontend/packages/denile/](../frontend/packages/denile/)                         | Packaged P&ID viewer dependency                                      |
| [backend/src/](../backend/src/)                                                   | Rust service, stand intake, replication, and SQLite APIs             |
| [backend/database/](../backend/database/)                                         | Runtime SQLite database location                                     |
| [backend/log/](../backend/log/)                                                   | Generated per-run logs and telemetry captures                        |
| [docs/](./)                                                                       | Feature and developer guides                                         |
| [run](../run)                                                                     | Development launcher                                                 |

Generated bundles, dependency folders, and captured logs are runtime/build artifacts, not source architecture.
The Rust backend and frontend workspace both commit their dependency lockfiles;
use `cargo --locked` for backend builds and `npm ci` for frontend installs.

## Frontend

### App and screens

[`src/main.tsx`](../frontend/packages/webconsole/src/main.tsx) mounts [`App.tsx`](../frontend/packages/webconsole/src/App.tsx). `App.tsx` routes on the state returned by `auth/useAuthentication.ts`; `auth/AuthenticatedConsole.tsx` starts the provider, and `pages/DashboardPage/` owns dashboard interactions.

| Area                                                                                                                                                                                                                                                                       | Role                                                                |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| [`pages/EntryScreen/`](../frontend/packages/webconsole/src/pages/EntryScreen/)                                                                                                                                                                                             | Shared branded shell for entry forms                                |
| [`pages/LoginPage/`](../frontend/packages/webconsole/src/pages/LoginPage/)                                                                                                                                                                                                 | Viewer sign-in form                                                 |
| [`pages/StandConnectionPage/`](../frontend/packages/webconsole/src/pages/StandConnectionPage/)                                                                                                                                                                             | Saves stand endpoints and opens live or demo mode                   |
| [`components/DashboardCanvas/`](../frontend/packages/webconsole/src/components/DashboardCanvas/)                                                                                                                                                                           | Creates dashboard modules and coordinates layout                    |
| [`components/ModuleFrame/`](../frontend/packages/webconsole/src/components/ModuleFrame/), [`ModuleWindow/`](../frontend/packages/webconsole/src/components/ModuleWindow/), [`FloatingModule/`](../frontend/packages/webconsole/src/components/FloatingModule/)             | Shared panel frame, pop-out, and positioning behavior               |
| [`components/ConsoleHeader/`](../frontend/packages/webconsole/src/components/ConsoleHeader/), [`ConsoleMenu.tsx`](../frontend/packages/webconsole/src/components/ConsoleHeader/ConsoleMenu.tsx), [`StatusBar/`](../frontend/packages/webconsole/src/components/StatusBar/) | Global controls, layout/menu actions, and connection/command status |
| [`auth/components/`](../frontend/packages/webconsole/src/auth/components/)                                                                                                                                                                                                 | Operator-only viewer account management                             |
| [`auth/tunnel/`](../frontend/packages/webconsole/src/auth/tunnel/)                                                                                                                                                                                                         | Cloudflare tunnel lifecycle and remote-viewing controls             |
| [`components/GdtTopicBinding/`](../frontend/packages/webconsole/src/components/GdtTopicBinding/)                                                                                                                                                                           | Topic selection UI for data-bound modules                           |
| [`components/BrandMark/`](../frontend/packages/webconsole/src/components/BrandMark/), [`branding.ts`](../frontend/packages/webconsole/src/config/branding.ts)                                                                                                              | Shared logo and its URL setting                                     |

### Dashboard modules

[`DashboardCanvas`](../frontend/packages/webconsole/src/components/DashboardCanvas/DashboardCanvas.tsx) maps module kinds to React panels in [`src/modules/`](../frontend/packages/webconsole/src/modules/).

| Module                                                                                                     | What it displays or does                                                           |
| ---------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| [`telemetry/`](../frontend/packages/webconsole/src/modules/telemetry/) — Telemetry overview                | Selects and displays stand channels; numeric channels can be dragged into a graph. |
| [`time-series-graph/`](../frontend/packages/webconsole/src/modules/time-series-graph/) — Time-series graph | Plots channels with trace, range, and saved-view controls.                         |
| [`pid/`](../frontend/packages/webconsole/src/modules/pid/) — P&ID                                          | Shows the stand piping and instrumentation diagram with data bindings.             |
| [`mode-controls/`](../frontend/packages/webconsole/src/modules/mode-controls/) — Mode & valve controls     | Sends operator mode, valve, and fire requests through the controller.              |
| [`mock-stand/`](../frontend/packages/webconsole/src/modules/mock-stand/) — Stand simulator                 | Injects simulated reports and command outcomes in demo mode.                       |
| [`operator-events/`](../frontend/packages/webconsole/src/modules/operator-events/) — Operator event log    | Shows searchable, filterable session events.                                       |
| [`placeholder/`](../frontend/packages/webconsole/src/modules/placeholder/) — Placeholder                   | Minimal temporary/example panel.                                                   |

Telemetry and graph panels can have multiple independent instances. The operational panels have one instance per layout. Modules use shared components for panel framing and layout; they use data-source and controller interfaces for readings and actions.

### Frontend source map

This compact map covers the webconsole source. Domain tests live in each area's `test/` folder.

```text
src/
├── App.tsx, App.css              # Route selection and app styling
├── main.tsx, index.css           # React entry point and global styles
├── api/configs.ts                # Unused example wrapper for the separate backend configs API
├── auth/
│   ├── authApi.ts, useAuthentication.ts # Browser auth API and session state
│   ├── AuthenticatedConsole.tsx  # Provider startup for an authenticated role
│   ├── accessRole.ts             # Shared browser/server role values
│   ├── server/                   # Vite access gateway and peer policy
│   ├── tunnel/                   # Cloudflare lifecycle, API, and controls
│   ├── components/               # Viewer account management
│   └── test/                     # Browser authentication tests
├── config/branding.ts            # Shared brand-mark URL
├── assets/                       # Static images and SVGs
├── styles/                       # Shared styles and tokens
├── controller/                   # Operator actions, simulators, and stand state
├── data/                         # GDT, command, telemetry, and status domains
├── layout/                       # Module geometry and saved layouts
└── modules/                      # Dashboard feature panels
```

#### [`src/controller/`](../frontend/packages/webconsole/src/controller/)

```text
controller/
├── UIController.ts         # Command/report lifecycle API
├── standProvider.ts        # Creates and disposes live/demo providers
├── gdtStandController.ts   # Maps controls to GDT topics
├── MockTopicStore.ts       # In-memory test topic state
├── simulators/             # Demo and legacy mock stand implementations
├── OperatorEventLog.ts     # Session event history
├── topics.ts               # UI mode, valve, request, and report types
├── gdtStandTopicNames.ts   # Shared stand topic names
├── valves.ts               # Valve identifiers and labels
├── modeRules.ts            # Advisory mode and valve rules
├── fireTiming.ts           # Fire timing validation
├── useStandMode.ts         # React mode subscription hook
├── index.ts                # Public exports
├── testing/                # Shared React test harness
├── test/                   # Controller/provider/simulator/rule tests
└── README.md               # Behavior and limitations
```

#### [`src/data/`](../frontend/packages/webconsole/src/data/)

```text
data/
├── gdt/                       # Bindings, channel adapters, and GDT providers
├── commands/                  # Command declarations and lifecycle tracking
├── telemetry/                 # Snapshot contracts and Live/Demo sources
├── connections/               # Stand connection topics and requests
├── providers/                 # Provider choice across reloads
├── status/                    # Status and communication projections
└── */test/                    # Tests grouped with each data domain
```

Display modules depend on the shared `DashboardDataSource` shape, so GDT and demo providers can supply readings through the same interface.

#### [`src/layout/`](../frontend/packages/webconsole/src/layout/)

```text
layout/
├── dashboardLayout.ts          # Module catalog, defaults, and geometry rules
├── useDashboardLayout.ts       # Live layout updates and persistence hook
├── layoutStorage.ts            # Active layout browser-storage helpers
├── layoutConfigurations.ts     # Named layout schema and import/export
├── *.test.ts                   # Dynamic module and named-layout tests
└── README.md                   # Persistence details
```

#### [`src/modules/`](../frontend/packages/webconsole/src/modules/) file map

```text
modules/
├── mock-stand/MockStandModule.tsx + CSS       # Demo stand simulator controls
├── mode-controls/ModeControlsModule.tsx + CSS # Mode, valve, and fire controls
├── operator-events/OperatorEventsModule.tsx  # Session event history
├── pid/
│   ├── PIDModule.tsx + CSS                    # P&ID panel
│   ├── DiagramPanel.tsx                       # Diagram view wrapper
│   ├── diagramDataSource.ts                   # Diagram data adapter
│   └── team-diagram.json                      # Diagram definition
├── placeholder/PlaceholderModule.tsx + CSS    # Temporary/example panel
├── telemetry/
│   ├── TelemetryModule.tsx + CSS              # Configurable telemetry table
│   ├── telemetrySettings.ts                   # Per-instance settings
│   ├── toTelemetryReadings.ts                 # Snapshot-to-row conversion
│   ├── useGdtTelemetryRows.ts                 # GDT telemetry hook
│   ├── channelDrag.ts                         # Graph drag payload
│   ├── types.ts, index.ts                     # Types and exports
│   └── *.test.ts                              # Settings tests
├── time-series-graph/
│   ├── TimeSeriesGraphModule.tsx + CSS        # Graph panel
│   ├── GraphPlot.tsx                          # Plot renderer
│   ├── graphMath.ts                           # Range and coordinate calculations
│   ├── graphSettings.ts                       # Saved graph settings
│   ├── toGraphSeries.ts                       # Channel-to-series conversion
│   ├── useGdtGraphLines.ts                    # GDT graph-line hook
│   ├── types.ts, index.ts                     # Types and exports
│   └── *.test.ts                              # Math, settings, drag/drop, GDT tests
├── CONTROL_PANELS.md                          # Control-panel behavior
└── README.md                                  # Module catalog and extension guide
```

The webconsole's [Vite config](../frontend/packages/webconsole/vite.config.ts), [Vitest config](../frontend/packages/webconsole/vitest.config.ts), [Playwright config](../frontend/packages/webconsole/playwright.config.ts), and [TypeScript configs](../frontend/packages/webconsole/) configure development/build/test tools; they are not runtime application modules.

### Global Data Table package

[`frontend/packages/global_data_source/src/`](../frontend/packages/global_data_source/src/) is the shared browser topic layer:

```text
global_data_source/src/
├── global_data_table.ts      # Coordinates topics and remote subscriptions
├── topic.ts                  # Topic read/write interfaces
├── topic_subscription.ts     # Topic subscription interfaces
├── types.ts, literals.ts     # Typed values and shared literals
├── network_schema.ts         # Stream message validation
├── network_serialize.ts      # Network message encoding/decoding
└── network_stream.ts         # WebSocket transport and lifecycle
```

## Backend

[`backend/src/main.rs`](../backend/src/main.rs) starts logging, SQLite, stand intake, command handling, replication, and the Axum server.

```text
backend/src/
├── main.rs                     # Startup, router, logging, runtime wiring
├── intake/
│   ├── nile_stand.rs           # Receives NILE telemetry
│   ├── nile_commands.rs        # NILE command handling
│   ├── command_log.rs          # Command log events
│   └── status_log.rs           # Status log events
├── topics/                     # Topic registry and stream_log.rs
├── stream/                     # Replication, schema, and WebSocket handling
├── sql/
│   ├── mod.rs                  # SQLite, API handlers, auth/session middleware
│   ├── configs.rs              # Separate configuration API and SQLite queries
│   └── users.rs                # Users and sessions
└── run_dir.rs                  # Per-run log directory path
```

The backend exposes login/setup/logout routes and protected config and WebSocket routes. SQLite stores account/session data and a separate `configs` API payload; the active dashboard named layouts, geometry, and module settings are browser-local. The config API wrapper at [`src/api/configs.ts`](../frontend/packages/webconsole/src/api/configs.ts) is currently unused by dashboard persistence. CORS and WebSocket origin checks are set when the router is built in [`main.rs`](../backend/src/main.rs).

## Runtime flow

1. Backend startup opens [`backend/database/data.db`](../backend/database/data.db), initializes tables, and starts stand intake and command tasks.
2. Intake publishes telemetry to `TopicRegistry`; `ReplicationServer` sends topic updates to browser GDT clients.
3. Frontend data sources turn GDT updates into snapshots consumed by telemetry, graph, and P&ID modules.
4. Operator modules call the controller/provider layer to issue actions; demo mode handles them locally, while live mode uses the backend/stand path.
5. Active layout geometry, named layout presets, and per-module display settings are stored in browser `localStorage` under role-specific keys; they are not synchronized to backend accounts. Layouts can be imported/exported. The backend `configs` routes are a separate API and are not used by this layout flow.

## Shared configuration and constants

| Concern                                             | Source and when it is used                                                                                                                                                                                                                                                            |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Backend listen address, broadcast size, log targets | Constants/statics in [`backend/src/main.rs`](../backend/src/main.rs), used at startup                                                                                                                                                                                                 |
| SQLite path and schema                              | [`backend/src/sql/mod.rs`](../backend/src/sql/mod.rs); creates [`backend/database/data.db`](../backend/database/data.db) and tables at startup                                                                                                                                        |
| CORS and allowed WebSocket origins                  | Router setup in [`backend/src/main.rs`](../backend/src/main.rs)                                                                                                                                                                                                                       |
| Per-run log path                                    | [`backend/src/run_dir.rs`](../backend/src/run_dir.rs); created when backend starts                                                                                                                                                                                                    |
| Stand topic names and telemetry mappings            | [`gdtStandTopicNames.ts`](../frontend/packages/webconsole/src/controller/gdtStandTopicNames.ts), [`topics.ts`](../frontend/packages/webconsole/src/controller/topics.ts), and [`data/gdt/`](../frontend/packages/webconsole/src/data/gdt/) mappings; imported by adapters/controllers |
| Demo/live provider choice                           | [`standProvider.ts`](../frontend/packages/webconsole/src/controller/standProvider.ts) and [`providerReload.ts`](../frontend/packages/webconsole/src/data/providers/providerReload.ts); resolved when the authenticated console starts                                                 |
| Module kinds, catalog, and default geometry         | [`dashboardLayout.ts`](../frontend/packages/webconsole/src/layout/dashboardLayout.ts); `MODULE_KIND` supplies the identifiers used by the catalog and renderer                                                                                                                        |
| Layout and module preferences                       | [`src/layout/`](../frontend/packages/webconsole/src/layout/) and module settings helpers; stored in browser local storage by role/instance                                                                                                                                            |
| Branding                                            | [`branding.ts`](../frontend/packages/webconsole/src/config/branding.ts); imported by BrandMark                                                                                                                                                                                        |
| Frontend proxy/build and dependencies               | [Vite config](../frontend/packages/webconsole/vite.config.ts), [webconsole package manifest](../frontend/packages/webconsole/package.json), [workspace manifest](../frontend/package.json), and [lockfile](../frontend/package-lock.json)                                             |
| Rust dependencies and toolchain                     | [`backend/Cargo.toml`](../backend/Cargo.toml), committed [`backend/Cargo.lock`](../backend/Cargo.lock), [`rust-toolchain.toml`](../backend/rust-toolchain.toml), and [`rustfmt.toml`](../backend/rustfmt.toml)                                                                           |

Stand endpoint addresses are entered at runtime in the [connection page](../frontend/packages/webconsole/src/pages/StandConnectionPage/). The Vite proxy bridges browser requests to the loopback backend in development.

## Further reading

- Setup and contribution: [README.md](../README.md), [CONTRIBUTING.md](../CONTRIBUTING.md)
- Data sources: [DATA_SOURCES.md](./DATA_SOURCES.md)
- Module development: [MODULE_DEVELOPER_GUIDE.md](./MODULE_DEVELOPER_GUIDE.md)
- Telemetry and graph behavior: [TELEMETRY_CHANNELS.md](./TELEMETRY_CHANNELS.md), [GRAPH_CONTROLS.md](./GRAPH_CONTROLS.md)
- Layout behavior and tests: [MOVING_RESIZING_SWEEP.md](./MOVING_RESIZING_SWEEP.md), [TESTING.md](./TESTING.md)
- Package details: [webconsole README](../frontend/packages/webconsole/README.md), [GDT README](../frontend/packages/global_data_source/README.md)
