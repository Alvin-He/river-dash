# Webconsole data layer

This folder adapts GDT and demo data for dashboard features and projects
observed command and connection state into UI-facing contracts.

- [`gdt/`](./gdt/) contains GDT binding validation, the shared topic/binding
  registry, schema/field helpers, timestamped topic writes, and the provider-
  scoped local Demo topic provider.
- [`commands/`](./commands/) contains pending-command tracking. The GDT-backed
  observer uses `GdtBindingHub.subscribeTopic`, sharing lifecycle ownership
  with other consumers of the same table/topic.
- [`../protocol/nileTopics.ts`](../protocol/nileTopics.ts) is the canonical
  source for NILE/GDT wire topic names; status decoders remain in focused
  protocol modules.
- [`telemetry/`](./telemetry/) contains provider origin labels and receipt-age
  formatting.
- [`connections/`](./connections/) contains stand connection topics and request
  publishing.
- [`providers/`](./providers/) carries provider selection across reloads.
- `../contracts/` and `../protocol/` hold neutral provider/event contracts and
  wire decoders shared by data and controller code.
- [`status/`](./status/) combines observed connection, command, and log state
  for the status bar and communication history. These are session
  observations, not durable backend histories or proof of physical execution.

Telemetry, graph, and P&ID features read topic updates through the shared GDT
binding hub. Provider origin is passed separately as immutable metadata. See
[`docs/DATA_SOURCES.md`](../../../../../docs/DATA_SOURCES.md) and the status
bar guide in `../components/StatusBar/README.md`.
