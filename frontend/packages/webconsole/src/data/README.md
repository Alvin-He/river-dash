# Webconsole data layer

This folder adapts provider data for dashboard UI and coordinates read-only
status, topic binding, and command-activity views. The GDT package provides
topic declarations and transport; this layer selects Live or Demo providers
and exposes app-facing contracts.

- `types.ts` defines snapshots, channels, samples, and freshness metadata.
- `dashboardDataSource.ts`, `gdtDataSource.ts`, and `demoDataSource.ts`
  implement snapshot sources; `useDataSnapshot.ts` subscribes React views.
- `gdtBinding.ts`, `gdtChannels.ts`, and `nileTelemetryTopics.ts` validate and
  map topic/field bindings used by telemetry and graph modules.
- `demoGdtProvider.ts` sets up the local Demo topic table.
- `providerReload.ts` carries the operator's one-time provider choice across
  the page reload used to initialize a provider.
- `statusSource.ts`, `pendingCommandSource.ts`, and
  `pendingCommandTracker.ts` project observed connection, log, and command
  activity into status-bar state. These are session observations, not durable
  backend histories or proof of physical execution.
- The remaining helpers publish stand-connection requests, parse NILE
  messages and command declarations, label origins, and adapt communication
  events.

The telemetry and graph modules currently subscribe to GDT fields directly;
the snapshot source remains the shared provider/status contract. See
[`docs/DATA_SOURCES.md`](../../../../../docs/DATA_SOURCES.md) and the status
bar guide in `../components/StatusBar/README.md`.
