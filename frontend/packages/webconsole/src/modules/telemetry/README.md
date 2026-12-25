# Telemetry overview

`TelemetryModule.tsx` displays configured whole GDT topics in a compact table.
Its Channels panel lets the user resolve a topic alias/name, configure an
optional unit, toggle the row, remove it, or clear the list. Each topic maps
to one row. Scalar numeric/integer, message, and enum values are displayed;
structured values are not expanded into selectable fields. Numeric rows can
be dragged into a graph.

The module subscribes directly to each resolved topic. A topic must exist when
the subscription starts; it does not wait for later declarations. The AGE
column measures time since this browser observed an update, not sensor age,
network latency, or health. Bindings persist their alias and unit; Topic
handles are resolved at runtime from the selected provider table.

## Implementation files

- `telemetrySettings.ts` validates and persists topic-row selections.
- `useGdtTelemetryRows.ts` subscribes directly to topics and converts supported
  scalar values into table rows with receipt times.
- `formatReceiptAge.ts` formats age from the browser-observed update time.
- `channelDrag.ts` defines the drag payload consumed by the graph module.
- `types.ts` and `index.ts` expose module types and exports.
- `TelemetryModule.tsx` uses Tailwind utilities for the table and Channels panel.

See the operator-oriented [telemetry controls guide](../../../../../../docs/TELEMETRY_CHANNELS.md)
and [GDT lifecycle guide](../../../../../../docs/DATA_SOURCES.md).
