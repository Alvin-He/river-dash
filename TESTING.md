# Testing River Dash

Stand-controller tests use browser-only simulations or in-memory backend-format frames. They do not send commands to NILE hardware or prove physical valve positions, even if a simulated request is accepted or marked `REPORTED`.

## Tools and test levels

| Level | Tool | Location | What it verifies |
| --- | --- | --- | --- |
| Unit | Vitest | `frontend/packages/webconsole/src/controller/*.unit.test.ts` and existing `*.test.ts` | Controller validation, mode/valve policy, fire timings, event-log limits, subscription isolation. |
| Unit | Vitest | `frontend/packages/webconsole/src/data/*.test.ts` and telemetry/graph/P&ID unit tests | Shared provider snapshots, GDT read-only integration and validation, source projections, timer cleanup, settings and graph math. |
| System | Vitest | `frontend/packages/webconsole/src/controller/UIController.system.test.ts` plus existing controller integration tests | `TopicUIController` + `MockTopicStore` + `MockStand` + event log request/response/report behavior. |
| UI | Playwright (Chromium) | `frontend/packages/webconsole/e2e/controller.spec.ts` | The visible mode/valve panel with a real browser, operator clicks, mock rejection, reported status, and Fire form validation. |
| Backend | Rust Test | `backend` | Unit tests on backend SQL and Auth. |
| Other package | Vitest | `frontend/packages/global_data_source/src/tests/` | Existing global data source tests. |

## Frontend Setup and commands

Use Node.js compatible with Vite 8 (Node 22.12+ or a later supported version) and npm. From the project root:

```sh
cd frontend
npm install
npm run build -w @river-dash/global-data-source
npx playwright install chromium
npm test
```

The root frontend `npm test` command executes global data source tests, dashboard data tests, controller unit/system tests, layout tests, Playwright UI tests and LAN access tests. Test scripts are defined in `frontend/package.json` and each workspace's `package.json`. To run a subset from `frontend`:

```sh
npm run test:controller -w @river-dash/webconsole
npm run test:data -w @river-dash/webconsole
npm run test:layout -w @river-dash/webconsole
npm run test:ui -w @river-dash/webconsole
npm run test -w @river-dash/global-data-source
```

Playwright starts a local Vite development server automatically on `127.0.0.1:4173` for the UI fixture at `/controller-test.html`. The port must be free. Its browser installation can need additional system libraries (e.g. `npx playwright install --with-deps chromium` on Linux). CI and a fresh checkout must run `npm install`; do not reuse `node_modules` copied from another OS. No `.env`, database, seed account, live telemetry source, backend server, or networked test stand is required.

## Backend Setup and commands
From project root:

```sh
cd backend
cargo test
```

This runs backend tests, including SQL, authentication, command declaration
consistency, retained-state bootstrap, and startup address configuration.
Address tests check independent destinations, invalid inputs, and delivery to
existing topic subscribers. These tests use in-memory replication channels,
not a connected stand.

## Report snapshot isolation

`UIController.unit.test.ts` verifies that consumers cannot modify the mock
stand's stored valve state by mutating a returned snapshot or subscription
payload. `TopicUIController` returns shallow copies because all valve state
entries are scalar strings. The tests also verify unsubscription. This protects
local report isolation; it does not authenticate hardware telemetry.

## Coverage and test behavior

- **Stand connection screen:** `e2e/stand-connection.spec.ts` checks operator entry, unavailable reports, live and demo navigation, reopening the screen from the menu, and the unchanged viewer sign-in flow. The UI tests mock access responses and either disable the live stream or intercept its WebSocket with synthetic backend-format reports to avoid hardware connections.

- **Unit:** the GDT adapter tests cover remote-only discovery, rejected wire frames, nested types, precision, source/receipt timestamps, shared-clock alignment despite receipt jitter, sub-millisecond samples, and zero-time graph anchors; the P&ID adapter tests check exact channel binding, current versus historical readings, missing values and subscription cleanup. Controller tests cover valid/invalid stand commands, reported-mode subscriptions and cleanup, independent valve snapshots, `validateFireTiming` signed/unsigned integer boundaries, and `OperatorEventLog` ordering, bounded retention, and callbacks. Existing mode-policy tests cover transitions and SAFE exceptions.
- **Communication log:** backend-format GDT frames cover all five stand log severities, unrecognized headers, multiline messages, request/response IDs and status codes, replies without observed requests, declaration-driven command and action labels, unchanged-sample suppression, connection-report changes, history retention and subscription cleanup. Status-bar error selection and pending-command semantics remain unchanged. Controller event-log tests cover the 500-entry limit.
- **Connection settings:** backend-format GDT frames cover read-only address declarations, independent connection reports, out-of-order updates within a declaration, new declaration clock resets, disconnect/reconnect and absence of transport writes. Address topics are excluded from telemetry discovery.
- **NILE telemetry and P&ID:** synthetic declarations check exact operational-topic exclusions, configured sensor discovery, declared enum labels, duplicate and mislabeled valve fields, and history retention across reported stand connection loss. The diagram adapter rejects ambiguous bindings and never reuses historical points as current readings.
- **Live monitoring:** backend-format GDT frames exercise the NILE 2.3.0 `Valve States` record, duplicate and mislabeled fields, declaration-driven enum decoding with arbitrary signed discriminants, dynamic field counts, classification, independence from command acknowledgments, stand/browser disconnects, and absence of writes.
- **System:** one test sends a valve request through the controller to the mock stand, checks its acceptance does **not** change the valve report, then checks the separate report and correlated log. Another changes a mode-entry prerequisite after the request but before mock evaluation, requiring rejection. A third confirms SAFE is available with missing telemetry and does **not** imply every valve is closed.
- **UI:** Playwright uses an explicit, deterministic development fixture containing the real React `ModeControlsModule` and `MockStandModule`, not direct React state manipulation. Tests click an Open button and the simulator's acknowledge/report buttons, verify SAFE hides manual valve controls and rejected requests do not change reported mode, and verify invalid Fire timings prevent submitting.

## Limits and future work

- `MockStand` is not a real control system. There are no hardware interlock, protocol, authentication, network, timeout, or physical feedback tests. Never interpret acceptance as proof of a physical actuation.
- Browser tests use Chromium with a simulated controller fixture or the dashboard with mocked role endpoints. They do not verify production authentication or real stand transport.
- A full test run requires native dependencies installed for the executing OS. Install dependencies on the target OS rather than copying `node_modules` between platforms.
- In CI, consider multiple browsers, accessibility checks, real connection-loss scenarios, log persistence/replay, and automated TypeScript checking (`npm run build -w @river-dash/webconsole`).

### Module membership and separate windows

`src/layout/dynamicModules.test.ts` and `layoutConfigurations.test.ts` cover
removing/restoring all module types, empty layouts, instance limits, and named
layout round-trips (`npm run test:layout` in the webconsole workspace).
`e2e/dashboard-modules.spec.ts` covers operator and viewer
permissions, default unlocked layout editing for both roles, role-local layout persistence, pop-out/dock, native window closure, removal of a detached module,
popup blocking, keyboard-only detached header visibility, detached window lifecycle across dashboard fullscreen,
shortcut handling in text inputs, detached header drag isolation, and switching providers. The shared shortcut matcher also has unit coverage. Native window stacking and multi-monitor
visibility require manual testing on the target browser and OS. Browser tests explicitly disable the
live socket or select demo mode so they do not contact stand hardware. Run them
from the webconsole workspace with `npm run test:ui -- dashboard-modules.spec.ts`.
The GDT `default_transport.test.ts` covers default, demo, offline and restricted
remote endpoint selection.
