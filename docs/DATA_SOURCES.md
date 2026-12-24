# Dashboard data inputs

River Dash uses the v2 `@river-dash/global-data-source` package (GDT) for typed
topic values, browser transport, and update propagation. Live and Demo use the
same feature-module code, but they receive different `GlobalDataTable`
instances.

## Provider and table ownership

| Provider | GDT table                                               | Transport and topic ownership                                                                                                                                                              |
| -------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Live     | The package singleton `GDT`                             | `standProvider.ts` replaces the singleton transport with `createDefaultTransport()`. Network-declared topics are remote-owned and updates notified locally are sent through the transport. |
| Demo     | A fresh `GlobalDataTable` created by `standProvider.ts` | Uses `TransportNothing`; `demoGdtProvider.ts` creates local simulated topics. Demo topic values cannot overwrite same-named Live topics.                                                   |

`StandProvider.table` is passed through `DashboardPage` and `DashboardCanvas`
to telemetry, graph, and P&ID modules. The controller and simulator use that
same selected table. The global `statusSource` is intentionally attached to
`GDT`, so the status bar's stand/network status remains the Live view even while
Demo controls use their private local table.

```text
App -> StandProvider
       ├─ Live: GDT + default transport
       └─ Demo: new GDT + TransportNothing + local simulated topics
                 │
                 ├─ controller / simulator
                 └─ DashboardCanvas -> telemetry, graph, P&ID

Global statusSource -> GDT (Live table)
```

## GDT v2 topic model

The v2 API exposes a table of typed root topics. `GlobalDataTable.get_topic(name)`
returns a `Result<Topic, ...>`. A `Topic` provides its typed data through
`get_data_reference()`, its most recent publisher timestamp through
`get_last_update_time()`, and native `EventTopicUpdate` notifications.
Declarations and current data are represented by the typed value tree; the
frontend no longer uses separate remote samples, topic-info metadata, or
read/write-mode fields.

The webconsole's `publishTopic()` helper in `data/gdt/topicAccess.ts` type-checks
a new typed value, applies its serialized update to the existing root value,
and calls `notify_ts()`. Mutating the existing value matters: replacing a
handle's reference is not a table write. If the wall clock has not advanced,
the helper advances the prior topic timestamp by one nanosecond so timestamp
comparison still observes every local publish. For a network-declared topic,
GDT propagates the notification through its configured transport. Local Demo
topics do not send to a network transport.

Network declarations are marked remote-owned by GDT. Topics created with
`create_topic(name, true, ...)` are local; Live operator-owned state is only
created locally when no corresponding topic exists. The frontend has no
read/write authorization modes: topic handles are mutable, and authorization
or ordering that is required for physical operations must be enforced outside
this frontend model. Controller mode rules are advisory UI policy, not GDT
read/write enforcement.

## Reads, subscriptions, and timestamps

`data/gdt/gdtBindingHub.ts` is webconsole application logic built directly on
v2 topic handles, not a package compatibility adapter. It shares one
`EventTopicUpdate` listener per table/topic among the telemetry, graph, P&ID,
and pending-command consumers. For ready values it resolves configured field
bindings in a batch. A topic is unavailable when it is not in the table or has
not received a timestamped update yet. Since v2 has no declaration/catalog
change event, the hub polls only a specifically requested missing topic until
it becomes available; it does not enumerate a topic catalog.

The status and controller sources also subscribe to native topic updates and
poll a bounded list of known topic names so a declaration arriving after
startup can be found. A changed publisher timestamp identifies a new sample.
The browser records `Date.now()` when it observes an update for the telemetry
AGE display; graph X coordinates use the publisher timestamp. Neither is a
sensor-health guarantee. v2 does not expose remote retirement or a transport
disconnected state, and no age-based stale threshold is inferred. Backend
connection-report topics show the last report received; a browser transport
loss alone does not clear those cached topic values.

## Topic binding and feature behavior

Telemetry and graph settings store explicit topic names, field paths, schema
descriptions, and optional units. The binding UI lets the user enter an exact
topic name and either load its currently available typed schema or edit a
schema manually. There is no topic picker catalog, automatic topic discovery,
or auto-discovered graph trace. Existing saved field and trace configurations
remain settings; a missing topic is shown as unavailable until it can be read.

GDT numeric types F32, F64, I16, I32, U16, and U32 are graphable numbers. I64
and U64 values within JavaScript's safe-integer range are numeric; larger values
are shown as exact decimal text to avoid precision loss. Messages and enum
values are text. Group, Record, and ADT values expose nested selectable paths.
The protocol has no unit metadata, so units remain manually configured or
blank.

Graph history is in-memory and bounded to 3,601 points and one hour per line,
whichever limit is reached first. Equal timestamps replace the prior point;
older timestamps are ignored. Unsubscribed periods are not backfilled.

Demo initializes local stand-control topics and four seeded telemetry topics
(`Demo/ChamberPressure`, `Demo/FuelPressure`, `Demo/OxidizerPressure`, and
`Demo/Temperature`) and updates those values every 500 ms. Command acceptance
and simulated report publication are separate local GDT updates. Demo data is
software-generated, not hardware evidence.

## Relevant implementation files

Paths below are relative to `frontend/packages/webconsole/src/`:

| File                                            | Responsibility                                                                           |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `controller/standProvider.ts`                   | Selects Live/Demo tables and owns provider resources.                                    |
| `data/gdt/topicAccess.ts`                       | Typed in-place update and timestamped v2 notification helper.                            |
| `data/gdt/gdtBindingHub.ts`                     | Shares native topic listeners and batches configured field resolution.                   |
| `data/gdt/gdtBinding.ts`                        | Schema validation, nested field paths, and value extraction.                             |
| `data/gdt/demoGdtProvider.ts`                   | Creates local Demo topics and seeded telemetry.                                          |
| `controller/gdtStandController.ts`              | Reads reports and publishes commands through v2 topic handles.                           |
| `controller/simulators/GdtDemoStand.ts`         | Processes local Demo commands and publishes later reports.                               |
| `data/status/statusSource.ts`                   | Reads known Live status topics by typed value and timestamp.                             |
| `data/status/communicationLogSource.ts`         | Projects observed command, response, log, and status updates into the session event log. |
| `modules/telemetry/useGdtTelemetryRows.ts`      | Resolves selected fields and tracks browser-observed update times.                       |
| `modules/time-series-graph/useGdtGraphLines.ts` | Resolves selected fields and maintains bounded graph history.                            |
| `modules/pid/diagramDataSource.ts`              | Supplies selected-table topic values to the P&ID viewer.                                 |

## Useful checks

From `frontend/`:

```sh
npm run build:gdt
npm run build:web
npm test
npm run lint
```

These run package builds, the GDT and webconsole Vitest suites, and both
frontend lint suites. They do not connect to stand hardware.
