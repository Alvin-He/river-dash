# Telemetry overview

`TelemetryModule.tsx` displays configured GDT topic fields in a compact table.
Its Channels panel can add a topic by exact name, load its current declaration
or enter a manual schema, toggle fields, remove rows, and clear the list.
Adding a topic expands its scalar fields, subject
to the 512-row settings limit. Numeric rows can be dragged to a graph.

Each instance reads and writes its own validated settings through the storage
key supplied by `DashboardCanvas`. The same settings can be captured in named
layout configurations. The AGE column measures time since browser receipt; it is
not sensor age, network latency, or a health indicator. Schema mismatch and
unavailable topic states should not be read as current measurements.

## Implementation files

- `telemetrySettings.ts` validates, defaults, and persists row selection.
- `useGdtTelemetryRows.ts` subscribes to topic fields and maps current values
  and receipt times into table rows.
- `formatReceiptAge.ts` formats age using the time this browser observed a v2
  topic timestamp change.
- `channelDrag.ts` defines the drag payload consumed by the graph module.
- `types.ts` and `index.ts` expose module types and exports.
- `TelemetryModule.module.css` owns table and Channels-panel styling.

See the operator-oriented [telemetry controls guide](../../../../../../docs/TELEMETRY_CHANNELS.md)
and [GDT lifecycle guide](../../../../../../docs/DATA_SOURCES.md).
