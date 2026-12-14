# Configuring telemetry displays

Each telemetry display has its own list of selected GDT fields. The **Channels**
panel can add any declared topic or a manually entered topic/schema. By default,
automatic discovery is enabled: declared topics accepted by
`isStandTelemetryTopic` are added as they appear. River Dash operational topics
such as command and connection reports are excluded from this auto-discovery.

Adding a topic creates rows for its scalar fields, initially visible. The list
supports up to 512 rows. You can hide a row without removing its configuration,
or remove it from the list. Numeric fields can be dragged to a graph. Automatic
discovery can be disabled in the Channels panel; manually added topics remain
available.

Selections, visibility, and discovery preference are saved as JSON in
browser-local storage per telemetry module instance. Named dashboard layouts
also capture and restore these settings. If browser storage is unavailable,
changes remain usable for the current session.

The table shows the configured topic/field, its latest accepted value, and
elapsed browser receipt time. AGE is not sensor age, network latency, or a
health indicator. A disconnected topic is reported as disconnected; do not
interpret this as a current reading.

## Source files

- `frontend/packages/webconsole/src/modules/telemetry/TelemetryModule.tsx`:
  telemetry table, field selection and visibility controls.
- `frontend/packages/webconsole/src/modules/telemetry/telemetrySettings.ts`:
  JSON validation, per-display persistence, and the 512-row limit.
- `frontend/packages/webconsole/src/modules/telemetry/useGdtTelemetryRows.ts`:
  GDT field subscriptions and value extraction.
- `frontend/packages/webconsole/src/components/GdtTopicBinding/GdtTopicBinding.tsx`:
  dynamic topic picker and manual schema editor.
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
