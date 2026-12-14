# Telemetry overview

`TelemetryModule.tsx` displays configured GDT topic fields in a compact table.
Its Channels panel can add a declared topic or manual schema, toggle fields,
remove rows, clear the list, and enable or disable discovery of topics accepted
by `isStandTelemetryTopic`. Adding a topic expands its scalar fields, subject
to the 512-row settings limit. Numeric rows can be dragged to a graph.

Each instance reads and writes its own validated settings through the storage
key supplied by `DashboardCanvas`. The same settings can be captured in named
layout configurations. The AGE column measures time since browser receipt; it is
not sensor age, network latency, or a health indicator. Schema mismatch and
disconnected topic states should not be read as current measurements.

## Implementation files

- `telemetrySettings.ts` validates, defaults, and persists row selection and
  auto-discovery settings.
- `useGdtTelemetryRows.ts` subscribes to topic fields and maps current values
  and receipt times into table rows.
- `formatReceiptAge.ts` formats local receipt age; the binding hub supplies the
  receipt timestamp alongside each ready topic update.
- `channelDrag.ts` defines the drag payload consumed by the graph module.
- `types.ts` and `index.ts` expose module types and exports.
- `TelemetryModule.module.css` owns table and Channels-panel styling.

See the operator-oriented [telemetry controls guide](../../../../../../docs/TELEMETRY_CHANNELS.md)
and [GDT lifecycle guide](../../../../../../docs/DATA_SOURCES.md).
