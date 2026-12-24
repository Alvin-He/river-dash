# Testing River Dash

Stand-controller tests use local software mocks and simulations. They do not
send commands to NILE hardware or prove physical valve positions, even if a
simulated request is accepted or marked `REPORTED`.

## Tools and test levels

| Level | Tool | Location | Coverage |
| --- | --- | --- | --- |
| Unit | Vitest | `frontend/packages/webconsole/src/controller/test/` | Controller validation, mode/valve policy, fire timings, event-log limits, and subscriptions. |
| Unit | Vitest | `frontend/packages/webconsole/src/data/*/test/`, telemetry/graph tests, and status-bar tests | GDT bindings, provider lifecycle, settings, graph math, status, and command tracking. |
| Component/system | Vitest | Webconsole component, controller and feature test files | React/component behavior, controller/system interactions, simulator behavior, and event logging. |
| Backend | Rust tests | `backend` | Backend SQL, authentication, and service behavior. |
| Other package | Vitest | `frontend/packages/global_data_source/src/test/` | Global data source unit tests. |

Webconsole Playwright browser UI/E2E testing has been removed. All Vitest tests,
including component/UI tests, remain part of the package scope.

## Frontend setup

Use Node.js supported by Vite 8 (Node 22.12 or newer) and npm. From
`frontend/`:

```sh
npm ci
npm run check
npm test
```

`npm run check` runs frontend lint, TypeScript production builds, and Prettier.
Its formatting step writes changes to authored frontend files. Focused test
commands:

```sh
npm run test:gdt
npm run test:controller -w @river-dash/webconsole
npm run test:data -w @river-dash/webconsole
npm run test:layout -w @river-dash/webconsole
```

## Backend tests

From `backend/`:

```sh
cargo +nightly test --locked
```

This runs backend tests, including SQL and authentication coverage. They do not
require a connected stand or stand simulator.

## Coverage notes

- GDT binding and hub tests cover v2 timestamped updates, nested/variant values,
  schema mismatches, known-topic availability polling, shared native listeners,
  and subscription cleanup. They do not test catalog discovery or remote
  disconnection states because those are not part of the v2 frontend model.
- Controller tests cover valid/invalid commands, report subscriptions, mode
  rules, independent valve-state copies, fire timing validation, and event-log
  behavior. System tests use a local GDT table and `GdtDemoStand` to verify that
  command acceptance is distinct from a simulated report.
- Component and feature tests cover status presentation, graph and telemetry
  settings, layout membership/configuration, shortcuts, and data formatting.
- The demo stand is not a real control system. Tests do not verify hardware
  interlocks, physical feedback, or a live stand.

See the [controller guide](../frontend/packages/webconsole/src/controller/README.md),
[data-source guide](DATA_SOURCES.md), and
[layout guide](../frontend/packages/webconsole/src/layout/README.md) for
behavior-specific details.
