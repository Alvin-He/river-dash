# Modules

This directory contains feature-specific dashboard modules. Each module has its
own folder and composes reusable components from `../components` rather than
implementing drag/resize behavior or duplicating the standard visual shell.

## Current modules

- `telemetry/TelemetryModule.tsx` — configurable GDT field display with an
  internal scrollable table, a **Channels** popover for adding topics and
  showing or hiding configured fields, browser-local persistence, and named
  layout support. Declared stand topics are auto-discovered by default; adding
  a topic includes its scalar fields. Numeric fields can be dragged into a graph. See
  [Telemetry controls](../../../../../docs/TELEMETRY_CHANNELS.md) for details.
- `time-series-graph/TimeSeriesGraphModule.tsx` — container-responsive graph
  with manual X/Y ranges, vertical wheel/drag panning, zoom, measurement
  selection, per-trace colors/styles, and saved-view persistence. See
  [Graph controls](../../../../../docs/GRAPH_CONTROLS.md) for operator behavior and
  warnings about the demo stream and mixed units.
- `placeholder/PlaceholderModule.tsx` — **temporary content**, used where a
  real feature is not implemented yet. It is a minimal `ModuleFrame` example,
  not the recommended full-feature implementation guide.

All modules can be added or removed from the console menu. Graph and telemetry
panels support repeated instances with independent saved settings; operational
panels have one instance per layout. The active and named layouts preserve
module membership. Each module uses the shared frame for pop-out and
remove actions and the shared provider for data when applicable.

## Adding a module type

1. Create a feature folder with a React component, an optional CSS Module,
   and an optional `index.ts` export.
2. Render content inside `ModuleFrame`, supplying a title. Features do not
   create their own `FloatingModule` or `ModuleWindow` wrappers.
3. Add the kind, label and instance limit to `MODULE_CATALOG` and its default
   geometry to `defaults` in `../layout/dashboardLayout.ts`. Set per-kind
   minimum sizes only when needed.
4. Add the renderer to `DashboardCanvas.tsx`. The shared loop supplies geometry,
   module actions and pop-out behavior to registered instances.
5. Forward affected-neighbor highlighting to the frame, and verify the module
   at its minimum dimensions and in a detached window.

### Child layout requirements

`ModuleFrame` owns the border/header and renders its children in a padded,
`display: flex`, `flex: 1`, `overflow: hidden` content region. Children do **not**
have to be flex boxes and are **not** required to implement resizing. They must
adapt to the space: `flex: 1`, `min-width: 0`, and `min-height: 0` are useful
for flexible children, and any list/table needing scrollbars should set its
**own** `overflow: auto`.

A child CSS `min-width` or `min-height` does **not** change the dashboard's
geometry constraints. Set geometry limits in `dashboardLayout.ts` and keep
`FloatingModule` minimums consistent. There is no feature-level maximum-size
or dynamic-resize API at present.

For exact file paths, a full JSX registration example, API details, styling
ownership, and saved-layout caveats, see the repository's
[`MODULE_DEVELOPER_GUIDE.md`](../../../../../docs/MODULE_DEVELOPER_GUIDE.md).
