# Dashboard data inputs

The dashboard has two operator-selectable providers: **Live** reads stand
telemetry from the local GDT transport, and **Demo** uses a local simulator.
The operator chooses between them on the **Connect to NILE** screen. Authenticated
viewers always enter Live monitoring. A missing or empty Live catalog stays
empty; the application does not silently replace it with Demo data.

Telemetry Overview and Time Series Graph modules subscribe to configured GDT
topic fields. Demo topics are local; Live topics are remote. The dashboard also
maintains a `DashboardDataSource` snapshot for provider state and shared
read-only projection APIs, but the current table and graph views bind directly
to GDT topics so they can select nested fields and manual schemas. Control
commands use a separate controller/provider path. Provider selection is made
on the connection screen and carried across the provider-initializing reload.
The GDT transport still honors the internal `experimentalStream=0` URL marker
to explicitly disable its live socket; this is not a supported way to select
Demo data or configure a stand endpoint.

```text
StandProvider (live or demo)
  ├─ DashboardDataSource ─ DashboardCanvas subscription ─ provider snapshot
  ├─ Telemetry Overview ─ configured GDT topic/field subscriptions
  ├─ Time Series Graph ─ configured GDT topic/field subscriptions
  └─ UIController / simulator (operator controls only)
```

Source paths below are relative to `frontend/packages/webconsole/src/`:

| File                                             | Responsibility                                                                    |
| ------------------------------------------------ | --------------------------------------------------------------------------------- |
| `controller/standProvider.ts`                    | Selects Live or Demo and constructs/disposes provider resources.                  |
| `data/telemetry/dashboardDataSource.ts`          | Adapts remote read-only GDT topics for Live telemetry.                            |
| `data/telemetry/demoDataSource.ts`               | Standalone synthetic snapshot source used by data-provider tests/fixtures.        |
| `data/gdt/demoGdtProvider.ts`                    | Creates the local Demo GDT topics and seeded telemetry feed.                      |
| `data/gdt/gdtDataSource.ts`                      | Converts read-only GDT declarations and samples to immutable dashboard snapshots. |
| `data/gdt/gdtChannels.ts`                        | Flattens declarations and decodes accepted wire values.                           |
| `data/telemetry/useDataSnapshot.ts`              | Subscribes to snapshots with React `useSyncExternalStore`.                        |
| `data/telemetry/types.ts`                        | Source, channel, sample, feed and snapshot contracts.                             |
| `modules/telemetry/useGdtTelemetryRows.ts`       | Subscribes to configured table fields and tracks receipt times.                   |
| `modules/time-series-graph/useGdtGraphLines.ts`  | Subscribes to configured graph fields and keeps bounded point histories.          |
| `components/DashboardCanvas/DashboardCanvas.tsx` | Owns provider snapshot subscription, layout and settings lifecycle.               |

## Provider contract

Implement `DashboardDataSource` from `data/telemetry/types.ts`:

- `getSnapshot()` returns the current immutable snapshot and must work before a
  subscription is made.
- `subscribe(onChange)` registers a notification callback and returns an
  idempotent unsubscribe function.
- Return the same snapshot object until data changes. On accepted updates,
  replace the snapshot and changed arrays/objects before notifying listeners.
- Keep channel IDs stable and unique. Numeric samples must be finite and sorted
  by their source timestamp in milliseconds. Text and boolean channels expose
  their latest sample or `null`.

Providers validate and normalize external values before publishing them. A
numeric channel marked unavailable has no current reading, though prior points
may remain visible in the graph. Zero, `false`, and empty text values are valid
readings. Graphs use numeric channels only. The table rounds Demo values to one
decimal place; other sources use their normal string representation.

AGE measures elapsed browser receipt time, not sensor age, network latency, or
stand health. Explicitly unavailable values show as unavailable; silence keeps
the last known value and its age increases. Stream labels identify the selected
provider and do not prove physical origin or connectivity.

## Live GDT behavior

The Live provider reads `GDT.get_remote_read_topics()` filtered to the stand
telemetry catalog. It does not expose a write API. Declaration placeholders are
not measurements; only accepted wire samples are displayed. Local Demo topics
are selected by the Demo provider, not mixed into Live. This data selection is
not an authorization boundary.

The browser connects to the backend WebSocket at `ws://127.0.0.1:9090/stream/ws`
through the GDT package's default transport. The backend currently permits this
stream only from local frontend origins. Cloudflare viewer access does not
provide live telemetry. See the [access notes](AUTH_DEVELOPMENT.md) and
[remote viewing guide](CLOUDFLARE_TUNNEL.md).

The current dashboard provider uses Unix publisher timestamps. GDT timestamps
are converted from nanoseconds to graph milliseconds; samples from traces must
share a clock domain for meaningful alignment. The protocol does not identify
clock domains or reliably signal resets. Browser receipt time is tracked
separately and is used for AGE. No stream silence threshold is configured for
Live feeds by default.

The standalone GDT data-source adapter keeps up to 10,000 points per numeric
channel. The graph's direct GDT subscription keeps up to 3,601 points and one
hour of source time per configured line, whichever limit is reached first.
Equal graph timestamps replace the prior point; older frames are ignored.
These are in-memory display buffers, not recorders, and they do not backfill
samples while unsubscribed.

GDT numeric types F32, F64, I16, I32, U16, and U32 become numeric readings.
I64/U64 values are represented as exact decimal text to avoid precision loss.
Messages and enum values become text; Group, Record, and ADT declarations are
flattened into field channels. The current protocol supplies no unit metadata,
so units are left blank rather than inferred from names.

## Demo behavior

Demo initializes local stand-control topics and four seeded telemetry topics
(`Demo/ChamberPressure`, `Demo/FuelPressure`, `Demo/OxidizerPressure`, and
`Demo/Temperature`). It updates those values every 500 ms. The source is local
to the browser and does not send commands or telemetry to hardware. Telemetry
panels auto-discover the demo measurement topics; graph lines are added through
the graph's topic picker. The separate standalone `demoDataSource.ts` fixture
contains eight synthetic channels and a 10,000-sample history, but it is not the
provider used by the application dashboard.

## Settings and retention

Graph and telemetry selections are stored per module instance in browser storage
and are included in named layout exports. Removing and later re-adding a module
starts it with defaults unless a saved layout restores its settings. A channel
that disappears does not erase its saved selection. Layout preferences are
browser-local and role-scoped; see the [layout guide](../frontend/packages/webconsole/src/layout/README.md).

## Useful checks

From `frontend/`, rebuild the GDT package after changing its exported API, then
run the focused source and UI checks as needed:

```sh
npm run build -w @river-dash/global-data-source
npm run test:data -w @river-dash/webconsole
npm run test:ui -w @river-dash/webconsole -- dashboard-modules.spec.ts
```

Data provider unit tests use in-memory sources and do not open a socket. Browser
tests use explicit fixtures or Demo mode; they are not tests against a hardware
stand.
