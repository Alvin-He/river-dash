# Configuring telemetry displays

Each telemetry display keeps its own list of selected GDT fields. In the
display's **Channels** panel, use **Add topic** to select any declared GDT topic
or enter its exact name and schema manually. The selector discovers topics
dynamically; there is no fixed telemetry topic catalog in the frontend.

Adding a topic adds each scalar field in its schema to that display. Across
the entire display, the first five configured rows are checked by default;
fields beyond that global five-row limit remain in the list unchecked and can
be shown by checking them. Unchecking a field hides it from the table but
keeps its selection and GDT subscription, so it can be shown again without
reconfiguring it. Removing a field deletes the selection. Numeric fields can
be dragged to a time-series graph.

Each display's selections and visibility are saved as JSON in browser storage,
independently of other telemetry displays. Named dashboard layouts also save
and restore the configured rows. Older visibility-only settings are ignored.
If browser storage is unavailable, changes remain usable for the current
session.

The table shows the topic and selected field, its latest value, and elapsed
time since the browser received it. This age is not a sensor-age or health
indicator. A disconnected topic retains its last value and continues aging.

## Source files

- `frontend/packages/webconsole/src/modules/telemetry/TelemetryModule.tsx`:
  telemetry table, field selection and visibility controls.
- `frontend/packages/webconsole/src/modules/telemetry/telemetrySettings.ts`:
  JSON validation, per-display persistence and five-row default visibility.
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
