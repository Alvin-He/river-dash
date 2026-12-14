# Dashboard data inputs

The dashboard has two operator-selectable providers: **Live** reads stand
telemetry through the GDT transport, and **Demo** uses local simulated GDT
topics. Operators choose a provider on **Connect to NILE**. Authenticated
viewers always enter Live monitoring. A missing or empty Live catalog stays
empty; the application does not silently replace it with Demo data.

Telemetry Overview, Time Series Graph, and P&ID features read configured GDT
topics through one shared binding hub. The hub owns one topic lifecycle
subscription per GDT table/topic, batches selected field resolution for each
update, and releases the source listener when its last subscriber leaves.
Provider origin is immutable metadata from `StandProvider`, separate from GDT
topic data. Control commands use a separate controller/provider path. The GDT
transport still honors the internal `experimentalStream=0` URL marker to
explicitly disable its live socket; this is not a supported way to select Demo
data or configure a stand endpoint.

Pending-command observation uses the table-scoped binding hub as well. The hub
remains limited to shared topic and binding consumers; status, controller,
command, and catalog lifecycle owners retain their current scopes.

```text
StandProvider (live or demo)
  ├─ origin metadata ─ DashboardCanvas / module labels
  ├─ GDT binding hub ─ telemetry field subscribers
  │                   ├ graph line subscribers
  │                   └ P&ID topic subscribers
  └─ UIController / simulator (operator controls only)
```

Source paths below are relative to `frontend/packages/webconsole/src/`:

| File                                             | Responsibility                                                               |
| ------------------------------------------------ | ---------------------------------------------------------------------------- |
| `contracts/dashboardProvider.ts`                 | Provider modes and display origins.                                          |
| `contracts/valveIds.ts`                          | Stable valve identifiers shared by protocol and controller code.             |
| `protocol/commandMessages.ts`                    | Shared NILE command declaration and message decoding.                        |
| `protocol/nileTopics.ts`                         | Canonical NILE/GDT wire topic names, including valve report topics.          |
| `protocol/connectionReports.ts`                  | Connection-report sample validation and payload decoding.                    |
| `protocol/gdtStandTopics.ts`                     | Stand GDT topic names and command variant declarations.                      |
| `protocol/gdtStandValues.ts`                     | Operating-mode and valve-report wire enums.                                  |
| `controller/standProvider.ts`                    | Selects Live or Demo, supplies origin metadata, and owns provider resources. |
| `controller/simulators/GdtDemoStand.ts`          | The only runtime Demo simulator; publishes distinct responses and reports. |
| `config/demoStand.ts`                            | Demo processing default, step delay, and deterministic telemetry settings. |
| `data/gdt/gdtBindingHub.ts`                      | Shares topic subscriptions and batches binding results per update.           |
| `data/gdt/gdtBinding.ts`                         | Validates schemas and resolves nested field paths and scalar values.         |
| `data/gdt/gdtFieldTypes.ts`                      | Shared GDT field kinds and display-name helper.                              |
| `data/gdt/demoGdtProvider.ts`                    | Creates local Demo stand topics and seeded telemetry updates.                |
| `modules/telemetry/useGdtTelemetryRows.ts`       | Subscribes to configured fields and records receipt times.                   |
| `modules/time-series-graph/useGdtGraphLines.ts`  | Subscribes to graph fields and keeps bounded point histories.                |
| `modules/pid/diagramDataSource.ts`               | Adapts shared topic updates to the P&ID viewer contract.                     |
| `components/DashboardCanvas/DashboardCanvas.tsx` | Supplies origin metadata and owns layout/settings lifecycle.                 |

## Shared topic and binding behavior

Each subscriber registers a topic or a `GdtTopicBinding` with the shared hub.
The hub preserves missing, declared, ready, schema-mismatch, unavailable, and
disconnected states. It resolves all selected bindings for a topic together,
using the declaration schema and flattened value once per update. Nested paths,
variants, and duplicate field names use the stable path rules in
`data/gdt/gdtBinding.ts`.

Live and Demo use the same module reading path: their GDT topics differ, but
feature modules do not branch on the transport. `StandProvider.origin` drives
the Live/Simulation window label and Stream/Demo module status labels. Origin
labels describe the selected provider, not sensor freshness, authorization, or
physical hardware state.

## Live GDT behavior

The browser connects to the backend WebSocket at
`ws://127.0.0.1:9090/stream/ws` through the GDT package's default transport.
The backend currently permits this stream only from local frontend origins.
Cloudflare viewer access does not provide live telemetry. See the
[access notes](AUTH_DEVELOPMENT.md) and
[remote viewing guide](CLOUDFLARE_TUNNEL.md).

GDT timestamps remain the graph time basis. Traces need a shared clock domain
for meaningful alignment; the protocol does not identify clock domains or
reliably signal resets. The binding hub records local `receivedAtMs` for ready
updates. The telemetry AGE column displays elapsed browser receipt time; it is
not sensor age, network latency, or a health indicator. No stream-silence
threshold or age-driven health alarm is inferred.

The graph retains at most 3,601 points and one hour of source time per selected
line, whichever limit is reached first. Equal timestamps replace the prior
point; older frames are ignored. These are in-memory display buffers, not
recorders, and they do not backfill samples while a line is unsubscribed.

GDT numeric types F32, F64, I16, I32, U16, and U32 become numeric fields.
I64/U64 values are represented as exact decimal text to avoid precision loss.
Messages and enum values become text. Group, Record, and ADT declarations
expose nested selectable fields. The current protocol supplies no unit
metadata, so units are left blank rather than inferred from names.

## Demo behavior

`GdtDemoStand` is the only runtime Demo simulator. Request acceptance and later
simulated reports are separate GDT updates, and the manual Demo panel can
inject or clear simulated reports. Demo data is software-generated and is not
hardware evidence. Demo initializes local stand-control topics and four seeded telemetry topics
(`Demo/ChamberPressure`, `Demo/FuelPressure`, `Demo/OxidizerPressure`, and
`Demo/Temperature`). It updates those values every 500 ms. The source is local
to the browser and does not send commands or telemetry to hardware. Telemetry
panels can discover the demo measurement topics; graph lines can be added
through the graph's topic picker.

## Settings and retention

Graph and telemetry selections are stored per module instance in browser
storage and included in named layout exports. Removing and later re-adding a
module starts it with defaults unless a saved layout restores its settings. A
topic that disappears does not erase its saved selection. Layout preferences
are browser-local and role-scoped; see the
[layout guide](../frontend/packages/webconsole/src/layout/README.md).

## Useful checks

From `frontend/`, run the focused data and UI checks as needed:

```sh
npm run test:data -w @river-dash/webconsole
npm run test:ui -w @river-dash/webconsole -- dashboard-modules.spec.ts
```

Data-provider unit tests use in-memory sources and do not open a socket.
Browser tests use explicit fixtures or Demo mode; they are not tests against
hardware.
