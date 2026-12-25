# Modules

This directory contains feature-specific dashboard modules. Each module has its
own folder and composes reusable components from `../components` rather than
implementing drag/resize behavior or duplicating the standard visual shell.

## Current modules

- `demo-stand/` — Demo-only simulator controls for simulated command responses and
  stand reports. It never sends commands to stand hardware.
- `mode-controls/` — operator requests for mode, valve, and Fire operations.
  Displayed state follows received reports; acceptance is not physical feedback.
- `operator-events/` — searchable, filterable event history held in browser
  memory for the current session.
- `pid/` — P&ID viewer and GDT-backed telemetry adapter. Its checked-in diagram
  currently contains explicitly marked demo bindings.
- `telemetry/` — manually configured whole-GDT-topic table,
  per-instance settings, and numeric drag-to-graph. See
  [Telemetry controls](../../../../../docs/TELEMETRY_CHANNELS.md).
- `time-series-graph/` — numeric whole-topic traces with range, pan/zoom,
  styling, and per-instance saved settings. See
  [Graph controls](../../../../../docs/GRAPH_CONTROLS.md).
- `placeholder/` — generic temporary/fallback content, not a registered
  feature in the normal dashboard catalog.

The catalog and renderer are defined in
[`dashboardLayout.ts`](../layout/dashboardLayout.ts) and
[`DashboardCanvas.tsx`](../components/DashboardCanvas/DashboardCanvas.tsx).
Users can add or remove catalog modules while layout editing is
unlocked; the dashboard may be empty. Telemetry and graph panels can each have
up to eight instances with independent settings. The other catalog modules are
limited to one instance each. Active and named layouts preserve membership.
All panels use the shared window/frame components; live data and operator
actions are supplied through the data and controller interfaces where needed.

Each feature folder has a README describing its current implementation and
important limitations. [`CONTROL_PANELS.md`](./CONTROL_PANELS.md) covers the
shared operational behavior of the simulator, controls, and event history.

## Adding a module type

1. Create a feature folder with a React component and an optional `index.ts`
   export. Prefer Tailwind utilities for ordinary feature styling; retain CSS
   only for a specialized visualization or interaction rule that is clearer
   and more maintainable there.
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
