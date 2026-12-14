# Webconsole data layer

This folder adapts GDT and demo data for dashboard features and projects
observed command and connection state into UI-facing contracts.

- [`gdt/`](./gdt/) contains GDT bindings, channel adapters, telemetry topic
  declarations, and the local Demo topic provider.
- [`commands/`](./commands/) contains command declarations, NILE message
  parsing, and pending-command tracking.
- [`telemetry/`](./telemetry/) defines channel/snapshot types, Live and Demo
  data sources, origin labels, and the React snapshot subscription.
- [`connections/`](./connections/) contains stand connection topics and
  request publishing.
- [`providers/`](./providers/) carries provider selection across reloads.
- [`status/`](./status/) combines observed connection, command, and log state
  for the status bar and communication history. These are session
  observations, not durable backend histories or proof of physical execution.

The telemetry and graph modules currently subscribe to GDT fields directly;
the telemetry snapshot source remains the shared provider/status contract. See
[`docs/DATA_SOURCES.md`](../../../../../docs/DATA_SOURCES.md) and the status
bar guide in `../components/StatusBar/README.md`.
