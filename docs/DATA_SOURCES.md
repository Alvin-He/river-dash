# Dashboard data inputs

River Dash uses the v2 `@river-dash/global-data-source` package (GDT) for typed
topics, browser transport, and update propagation. Live and Demo use the same
feature code with different `GlobalDataTable` instances.

## Provider and table ownership

| Provider | GDT table | Transport and topic ownership |
| --- | --- | --- |
| Live | Package singleton `GDT` | `standProvider.ts` installs the default transport; network-declared topics are remote-owned. |
| Demo | Fresh table owned by `standProvider.ts` | `TransportNothing`; `demoGdtProvider.ts` creates local simulated topics. |

`StandProvider.table` flows through `DashboardPage` and `DashboardCanvas` to
telemetry, graph, and P&ID. The controller and simulator use the selected
table. The global `statusSource` remains attached to `GDT` (Live) while Demo
controls use their private table.

## GDT v2 topic model

`GlobalDataTable.get_topic(name)` returns a `Result<Topic, ...>`. A `Topic`
exposes typed data through `get_data_reference()`, publisher time through
`get_last_update_time()`, and update events through `EventTopicUpdate`.
Declarations and values are represented by typed value trees; the frontend
does not use separate remote samples, topic-info metadata, or read/write-mode
fields.

`data/gdt/topicAccess.ts` contains direct topic access and the timestamped
`publishTopic()` helper. It applies a serialized update to the existing typed
value and calls `notify_ts()`; replacing a handle reference is not a table
write. For network-declared topics, GDT propagates the notification through
its configured transport. Local Demo topics do not send to a network
transport.

## Reads, subscriptions, and timestamps

Webconsole consumers subscribe directly to individual resolved topic handles.
`data/gdt/topicSubscription.ts` supplies a small native-event subscription
helper and resolves saved `GdtTopicBinding` aliases against the selected table.
There is no application-level binding hub, batching layer, or topic catalog.
Consumers subscribe only if a topic resolves when the subscription starts;
they do not discover a topic declared later. `statusSource`, pending-command
tracking, P&ID, telemetry, and graph consumers own their topic subscriptions
and clean them up with their own lifecycles. The exported status and pending
sources observe Live `GDT`; `createGdtPendingCommandSource(table)` can be
instantiated for another table. P&ID, telemetry, and graph receive the selected
provider table.

A timestamp change identifies a new topic update. Telemetry records
`Date.now()` when the browser observes an update for its AGE display; graph X
coordinates use the publisher timestamp. Neither is a sensor-health guarantee.
GDT v2 does not expose remote retirement or transport-disconnected state, and
the frontend does not infer a stale threshold. Backend connection-report
topics show the last report received; browser transport loss alone does not
clear cached topic values.

## Whole-topic bindings and feature behavior

`GdtTopicBinding` contains `topic_alias`, optional display `unit`, and a
resolved `Topic` handle when available. Persisted settings keep the alias and
unit; live handles are resolved again through the selected provider table.
Bindings refer to whole topics—there is no schema editor, nested field path,
or scalar-field expansion. The telemetry table displays scalar numeric,
integer, message, and enum values. The graph plots numeric scalar values only.
Structured Group, Record, and ADT values are not flattened into selectable
fields. Telemetry numeric rows can be dragged into the graph.

Units are manually configured because the protocol has no unit metadata. The
graph history is in-memory, bounded to 3,601 points and one hour per line.
Equal timestamps replace the prior point; older timestamps are ignored;
unsubscribed periods are not backfilled.

## Demo topics

Demo initializes local stand-control topics and four seeded telemetry topics
(`Demo/ChamberPressure`, `Demo/FuelPressure`, `Demo/OxidizerPressure`, and
`Demo/Temperature`) and updates those values every 500 ms. Command acceptance
and simulated report publication are separate local GDT updates. Demo data is
software-generated, not hardware evidence.

## Relevant implementation files

Paths below are relative to `frontend/packages/webconsole/src/`:

| File | Responsibility |
| --- | --- |
| `controller/standProvider.ts` | Selects Live/Demo tables and owns provider resources. |
| `data/gdt/topicAccess.ts` | Direct topic reads and typed timestamped topic updates. |
| `data/gdt/topicSubscription.ts` | Direct event subscriptions and binding-alias resolution. |
| `data/gdt/gdtBinding.ts` | Whole-topic binding type and persisted-binding validation. |
| `data/gdt/demoGdtProvider.ts` | Creates local Demo topics and seeded telemetry. |
| `controller/gdtStandController.ts` | Reads reports and publishes commands through v2 topic handles. |
| `controller/simulators/GdtDemoStand.ts` | Processes local Demo commands and publishes later reports. |
| `data/status/statusSource.ts` | Reads known Live status topics by typed value and timestamp. |
| `data/commands/pendingCommandSource.ts` | Observes existing request/response topics directly. |
| `modules/telemetry/useGdtTelemetryRows.ts` | Reads scalar topic values and browser-observed update times. |
| `modules/time-series-graph/useGdtGraphLines.ts` | Subscribes to numeric whole-topic values and maintains bounded history. |
| `modules/pid/diagramDataSource.ts` | Supplies selected-table topic values to the P&ID viewer. |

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
