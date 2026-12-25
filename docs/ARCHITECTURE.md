# River Dash Architecture

River Dash is a browser dashboard for NILE test stand telemetry and controls. The UI is a React/TypeScript app, the backend is a Rust/Axum service, and a shared Global Data Table (GDT) package handles typed topics and browser streaming.

This document and the [webconsole component map](./WEBCONSOLE_COMPONENT_MAP.md) describe the current runtime and source relationships. The older standalone diagram set is no longer part of this repository state.

## Repository map

| Path                                                                              | Contents                                                             |
| --------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| [frontend/](../frontend/)                                                         | npm workspaces, lockfile, and frontend build/test/lint scripts       |
| [frontend/packages/webconsole/](../frontend/packages/webconsole/)                 | React UI, dashboard modules, data/controller code, and Vitest tests |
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

[`src/main.tsx`](../frontend/packages/webconsole/src/main.tsx) mounts [`App.tsx`](../frontend/packages/webconsole/src/App.tsx). The app starts the selected live/demo provider, and `pages/DashboardPage/` owns dashboard interactions.

| Area                                                                                                                                                                                                                                                                       | Role                                                                |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| [`pages/StandConnectionPage/`](../frontend/packages/webconsole/src/pages/StandConnectionPage/)                                                                                                                                                                             | Saves stand endpoints and opens live or demo mode                   |
| [`components/DashboardCanvas/`](../frontend/packages/webconsole/src/components/DashboardCanvas/)                                                                                                                                                                           | Creates dashboard modules and coordinates layout                    |
| [`components/ModuleFrame/`](../frontend/packages/webconsole/src/components/ModuleFrame/), [`ModuleWindow/`](../frontend/packages/webconsole/src/components/ModuleWindow/), [`FloatingModule/`](../frontend/packages/webconsole/src/components/FloatingModule/)             | Shared panel frame, pop-out, and positioning behavior               |
| [`components/ConsoleHeader/`](../frontend/packages/webconsole/src/components/ConsoleHeader/), [`ConsoleMenu.tsx`](../frontend/packages/webconsole/src/components/ConsoleHeader/ConsoleMenu.tsx), [`StatusBar/`](../frontend/packages/webconsole/src/components/StatusBar/) | Global controls, layout/menu actions, and connection/command status |
| [`components/GdtTopicBinding/`](../frontend/packages/webconsole/src/components/GdtTopicBinding/)                                                                                                                                                                           | Topic-alias and optional-unit binding UI for data-bound modules       |
| [`components/BrandMark/`](../frontend/packages/webconsole/src/components/BrandMark/), [`branding.ts`](../frontend/packages/webconsole/src/config/branding.ts)                                                                                                              | Shared logo and its URL setting                                     |

### Dashboard modules

[`DashboardCanvas`](../frontend/packages/webconsole/src/components/DashboardCanvas/DashboardCanvas.tsx) maps module kinds to React panels in [`src/modules/`](../frontend/packages/webconsole/src/modules/).

| Module                                                                                                         | What it displays or does                                                           |
| -------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| [`telemetry/`](../frontend/packages/webconsole/src/modules/telemetry/) — Telemetry overview                    | Selects whole topics and displays supported scalar values; numeric rows can be dragged into a graph. |
| [`time-series-graph/`](../frontend/packages/webconsole/src/modules/time-series-graph/) — Time-series graph     | Plots numeric whole-topic values with trace, range, and saved-view controls.       |
| [`pid/`](../frontend/packages/webconsole/src/modules/pid/) — P&ID                                              | Shows the P&ID viewer with direct GDT topic subscriptions.                           |
| [`mode-controls/`](../frontend/packages/webconsole/src/modules/mode-controls/) — Stand controls / monitoring  | Displays reported state and sends operator requests through the controller.        |
| [`demo-stand/`](../frontend/packages/webconsole/src/modules/demo-stand/) — Stand simulator                    | Injects simulated reports and command outcomes in Demo mode.                       |
| [`operator-events/`](../frontend/packages/webconsole/src/modules/operator-events/) — Communication log         | Shows searchable, filterable session events.                                       |

Telemetry and graph panels can have up to eight independent instances each; the other catalog panels have one instance each. Every catalog panel can be added or removed while layout editing is unlocked. The placeholder component is a renderer fallback, not a catalog entry. Modules use shared components for panel framing and layout; data modules subscribe directly to resolved GDT topics, while operator actions use controller interfaces.

### Frontend source map

This compact map covers the webconsole source. Vitest tests are grouped by feature under `test/` directories or colocated with the implementation.

```text
src/
├── App.tsx, App.css              # Provider startup and app styling
├── main.tsx, index.css           # React entry point and global styles
├── config/branding.ts            # Shared brand-mark URL
├── assets/                       # Static images and SVGs
├── styles/                       # Shared styles and tokens
├── controller/                   # Operator actions, simulators, and stand state
├── contracts/                    # Provider and operator-event interfaces shared by layers
├── protocol/                     # Shared GDT topic contracts and wire decoders
├── data/                         # Direct GDT topic access, command tracking, and status domains
├── layout/                       # Module geometry and saved layouts
└── modules/                      # Dashboard feature panels
```

#### [`src/controller/`](../frontend/packages/webconsole/src/controller/)

```text
controller/
├── UIController.ts         # Command/report lifecycle API
├── standProvider.ts        # Creates and disposes live/demo providers
├── gdtStandController.ts   # Maps controls to GDT topics
├── testing/MockTopicStore.ts # In-memory test topic state
├── simulators/             # Browser-side Demo simulator
├── OperatorEventLog.ts     # Session event history
├── topics.ts               # UI mode, valve, request, and report types
├── valves.ts               # Valve identifiers and labels
├── modeRules.ts            # Advisory mode and valve rules
├── fireTiming.ts           # Fire timing validation
├── useStandMode.ts         # React mode subscription hook
├── index.ts                # Public exports
├── testing/                # Shared React test harness and mock topic store
├── test/                   # Controller/provider/simulator/rule tests
└── README.md               # Behavior and limitations
```

#### [`src/data/`](../frontend/packages/webconsole/src/data/)

```text
data/
├── gdt/                       # Whole-topic binding validation, direct subscription helpers, Demo provider
├── commands/                  # Command declarations and lifecycle tracking
├── telemetry/                 # Provider origin labels and receipt-age formatting
├── connections/               # Stand connection topics and requests
├── providers/                 # Provider choice across reloads
├── status/                    # Status and communication projections
└── */test/                    # Tests grouped with each data domain
```

Telemetry, graph, P&ID, status, and pending-command consumers subscribe directly to resolved topic handles. `GdtTopicBinding` stores a topic alias, optional unit, and runtime Topic handle; there is no binding hub or field-resolution batch.

Live modules receive the package singleton `GDT`. Demo modules receive a new,
local `GlobalDataTable` with `TransportNothing`; the two providers do not share
same-named topic values. Binding forms resolve an explicit alias/name against
the selected table. Topics must exist when a consumer subscribes; the frontend
does not provide late-topic discovery or a GDT catalog. Telemetry and graph
consume scalar whole-topic values rather than nested fields.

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
├── demo-stand/DemoStandModule.tsx + CSS       # Demo stand simulator controls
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
│   ├── formatReceiptAge.ts                    # Local receipt-age formatting
│   ├── useGdtTelemetryRows.ts                 # GDT telemetry hook
│   ├── channelDrag.ts                         # Graph drag payload
│   ├── types.ts, index.ts                     # Types and exports
│   └── *.test.ts                              # Settings tests
├── time-series-graph/
│   ├── TimeSeriesGraphModule.tsx + CSS        # Graph panel
│   ├── GraphPlot.tsx                          # Plot renderer
│   ├── graphMath.ts                           # Range and coordinate calculations
│   ├── graphSettings.ts                       # Saved graph settings
│   ├── useGdtGraphLines.ts                    # Direct numeric-topic graph hook
│   ├── types.ts, index.ts                     # Types and exports
│   └── *.test.ts                              # Math, settings, drag/drop, GDT tests
├── CONTROL_PANELS.md                          # Control-panel behavior
└── README.md                                  # Module catalog and extension guide
```

The webconsole's [Vite config](../frontend/packages/webconsole/vite.config.ts), [Vitest config](../frontend/packages/webconsole/vitest.config.ts), and [TypeScript configs](../frontend/packages/webconsole/) configure development/build/test tools; they are not runtime application modules. Browser UI/E2E testing has been removed; Vitest coverage remains.

### Global Data Table package

[`frontend/packages/global_data_source/src/`](../frontend/packages/global_data_source/src/) is the shared browser topic layer, consumed by webconsole as `@river-dash/global-data-source` v2:

```text
global_data_source/src/
├── global_data_table.ts      # Topic registry, singleton, and transport binding
├── topic/topic.ts            # Typed data handles and update events
├── topic/alias.ts            # Typed topic alias parsing
├── types/                    # Numeric, message, group/record, and ADT values
├── literals.ts               # Type and stream-message literals
├── network_schema.ts         # Stream message validation
├── network_serialize.ts      # Network message encoding/decoding
└── network_stream.ts         # WebSocket transport and lifecycle
```

The webconsole uses [`data/gdt/topicSubscription.ts`](../frontend/packages/webconsole/src/data/gdt/topicSubscription.ts)
for direct native update-event subscriptions and saved-alias resolution. GDT
v2 does not expose topic catalog, read/write-mode, remote-sample, or transport
disconnect metadata. The frontend reads typed values and compares publisher
timestamps; writes update the existing typed root value and call `notify_ts()`.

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

The backend exposes login/setup/logout routes and protected config and WebSocket routes. SQLite stores account/session data and a separate `configs` API payload; the active dashboard named layouts, geometry, and module settings are browser-local. The webconsole does not consume `/api/configs` for layout persistence. CORS and WebSocket origin checks are set when the router is built in [`main.rs`](../backend/src/main.rs).

## Runtime flow

1. Backend startup opens [`backend/database/data.db`](../backend/database/data.db), initializes tables, and starts stand intake and command tasks.
2. Intake publishes telemetry to `TopicRegistry`; `ReplicationServer` sends topic declarations and timestamped updates to the Live browser GDT.
3. `StandProvider` supplies either the shared Live GDT or an isolated local Demo GDT to `DashboardCanvas` and its data modules.
4. Data consumers resolve and subscribe to their specific topics directly. A topic missing at subscription time is not discovered later unless its source is recreated.
5. Controllers mutate typed topic data and notify it. Remote-owned topics propagate through the configured transport; Demo topics remain local. Frontend GDT has no read/write-mode authorization model.
6. Active layout geometry, named layout presets, and per-module display settings are stored in browser `localStorage`; they are not synchronized to backend accounts. Layouts can be imported/exported. The backend `configs` routes are a separate API and are not used by this layout flow.

## Shared configuration and constants

| Concern                                             | Source and when it is used                                                                                                                                                                                                                |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Backend listen address, broadcast size, log targets | Constants/statics in [`backend/src/main.rs`](../backend/src/main.rs), used at startup                                                                                                                                                     |
| SQLite path and schema                              | [`backend/src/sql/mod.rs`](../backend/src/sql/mod.rs); creates [`backend/database/data.db`](../backend/database/data.db) and tables at startup                                                                                            |
| CORS and allowed WebSocket origins                  | Router setup in [`backend/src/main.rs`](../backend/src/main.rs)                                                                                                                                                                           |
| Per-run log path                                    | [`backend/src/run_dir.rs`](../backend/src/run_dir.rs); created when backend starts                                                                                                                                                        |
| Stand wire topic names and command variants         | [`gdtStandTopics.ts`](../frontend/packages/webconsole/src/protocol/gdtStandTopics.ts), [`topics.ts`](../frontend/packages/webconsole/src/controller/topics.ts), and [`data/gdt/`](../frontend/packages/webconsole/src/data/gdt/) bindings |
| Demo/live provider choice                           | [`standProvider.ts`](../frontend/packages/webconsole/src/controller/standProvider.ts) and [`providerReload.ts`](../frontend/packages/webconsole/src/data/providers/providerReload.ts)                                                            |
| Module kinds, catalog, and default geometry         | [`dashboardLayout.ts`](../frontend/packages/webconsole/src/layout/dashboardLayout.ts); `MODULE_KIND` supplies the identifiers used by the catalog and renderer                                                                            |
| Layout and module preferences                       | [`src/layout/`](../frontend/packages/webconsole/src/layout/) and module settings helpers; stored in browser local storage by module/instance                                                                                              |
| Branding                                            | [`branding.ts`](../frontend/packages/webconsole/src/config/branding.ts); imported by BrandMark                                                                                                                                            |
| Frontend proxy/build and dependencies               | [Vite config](../frontend/packages/webconsole/vite.config.ts), [webconsole package manifest](../frontend/packages/webconsole/package.json), [workspace manifest](../frontend/package.json), and [lockfile](../frontend/package-lock.json) |
| Rust dependencies and toolchain                     | [`backend/Cargo.toml`](../backend/Cargo.toml), committed [`backend/Cargo.lock`](../backend/Cargo.lock), [`rust-toolchain.toml`](../backend/rust-toolchain.toml), and [`rustfmt.toml`](../backend/rustfmt.toml)                            |

Stand endpoint addresses are entered at runtime in the [connection page](../frontend/packages/webconsole/src/pages/StandConnectionPage/). The Vite proxy bridges browser requests to the loopback backend in development.

## Further reading

- Setup and contribution: [README.md](../README.md), [CONTRIBUTING.md](../CONTRIBUTING.md)
- Data sources: [DATA_SOURCES.md](./DATA_SOURCES.md)
- Module development: [MODULE_DEVELOPER_GUIDE.md](./MODULE_DEVELOPER_GUIDE.md)
- Telemetry and graph behavior: [TELEMETRY_CHANNELS.md](./TELEMETRY_CHANNELS.md), [GRAPH_CONTROLS.md](./GRAPH_CONTROLS.md)
- Layout behavior and tests: [MOVING_RESIZING_SWEEP.md](./MOVING_RESIZING_SWEEP.md), [TESTING.md](./TESTING.md)
- Package details: [webconsole README](../frontend/packages/webconsole/README.md), [GDT README](../frontend/packages/global_data_source/README.md)
