# Configuring telemetry displays

Each telemetry display has its own list of selected GDT fields. In **Channels**,
enter an exact topic name, then load its current declaration if it is already
available or edit a schema manually. There is no topic catalog or automatic
topic discovery. A manually entered topic can be saved before it appears; the
row reports unavailable until GDT has a timestamped value for that topic.

Adding a topic creates rows for its scalar fields, initially visible. The list
supports up to 512 rows. You can hide a row without removing its configuration,
or remove it from the list. Numeric fields can be dragged to a graph.

Selections and visibility are saved as JSON in browser-local storage per
telemetry module instance. Named dashboard layouts
also capture and restore these settings. If browser storage is unavailable,
changes remain usable for the current session.

The table shows the configured topic/field, its latest typed value, and elapsed
browser-observed time since the topic timestamp last changed. AGE is not sensor
age, network latency, or a health indicator. GDT v2 does not expose a separate
disconnected-topic state; unavailable or schema-mismatched values are not
current measurements.

## Source files

- `frontend/packages/webconsole/src/modules/telemetry/TelemetryModule.tsx`:
  telemetry table, field selection and visibility controls.
- `frontend/packages/webconsole/src/modules/telemetry/telemetrySettings.ts`:
  JSON validation, per-display persistence, and the 512-row limit.
- `frontend/packages/webconsole/src/modules/telemetry/useGdtTelemetryRows.ts`:
  GDT field subscriptions and value extraction.
- `frontend/packages/webconsole/src/components/GdtTopicBinding/GdtTopicBinding.tsx`:
  exact-name binding form, current-schema loader, and manual schema editor.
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
