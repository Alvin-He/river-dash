# Configuring telemetry displays

Each telemetry display has its own list of whole GDT topics. In **Channels**,
enter a topic alias/name that resolves in the selected provider's table and
optionally configure a unit. A topic must already exist when the telemetry
subscription starts; a saved binding does not wait for a later declaration.

Each selected topic creates one row. Rows can be hidden, removed, or cleared.
Scalar numeric/integer, message, and enum topic values are displayed. A
structured Group, Record, or ADT is not expanded into nested fields. Numeric
rows can be dragged to a graph.

Bindings and visibility are saved as JSON per module instance in browser-local
storage and can be captured in named dashboard layouts. The persisted binding
contains the alias and unit; the runtime Topic handle is resolved again from
the active provider table. If storage is unavailable, changes remain usable
for the current session.

The table shows the topic alias, latest supported scalar value, and elapsed
browser-observed time since the update. AGE is not sensor age, network latency,
or a health indicator. A topic missing at subscription time or without a
timestamped value displays as unavailable.

## Source files

- `frontend/packages/webconsole/src/modules/telemetry/TelemetryModule.tsx`:
  telemetry table and topic selection/visibility controls.
- `frontend/packages/webconsole/src/modules/telemetry/telemetrySettings.ts`:
  JSON validation, per-display persistence, and row limit.
- `frontend/packages/webconsole/src/modules/telemetry/useGdtTelemetryRows.ts`:
  direct topic subscriptions, scalar value conversion, and receipt times.
- `frontend/packages/webconsole/src/components/GdtTopicBinding/GdtTopicBinding.tsx`:
  topic alias resolution and optional unit editor.
- `frontend/packages/webconsole/src/components/DashboardCanvas/DashboardCanvas.tsx`:
  per-module settings save and restore.
- `frontend/packages/webconsole/src/layout/layoutConfigurations.ts`:
  telemetry settings in named layouts and portable files.

## Local checks

From `frontend/`:

```sh
npm run lint -w @river-dash/webconsole
npm run test:data -w @river-dash/webconsole
npm run test:layout -w @river-dash/webconsole
npm run build -w @river-dash/webconsole
```
