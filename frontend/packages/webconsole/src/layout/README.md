# Dashboard dragging, resizing, and geometry

All geometry is in CSS pixels relative to the scrollable module surface.
`DashboardCanvas` measures the actual viewport width using `ResizeObserver`.
`DEFAULT_SURFACE` (1888 × 1048) represents the content area of a default
**1920 × 1080 (16:9)** dashboard with no top bar and 16px canvas padding.
It is a geometry reference, not a fixed browser aspect ratio: the dashboard
always fills the available window. Smaller windows proportionally resize the
module rectangles while preserving their relative arrangement, restoring gaps
and respecting minimum sizes. If they cannot fit, modules reflow into scrollable
rows; no CSS zoom or transform changes pointer coordinates.

## Ownership and lifecycle

1. `DashboardCanvas.tsx` registers each visible `FloatingModule`, supplies
   `positions[id]`, and connects drag/resize handlers to `useDashboardLayout`.
2. `FloatingModule.tsx` adapts `react-rnd` drag/resize events. Dragging starts
   on the `ModuleFrame` header (`drag-handle`), not the child body.
3. `useDashboardLayout.ts` owns committed geometry, drag previews, resize-start
   snapshots, live resizes, and active-layout autosave (`river-dash-layout-v1`).
   All committed edits use one path to persist geometry and clear interaction
   state. It exposes `getLayoutSnapshot` and `applyLayoutSnapshot` through the
   canvas ref; loading validates and normalizes settings before applying them.
4. `layoutConfigurations.ts` validates and stores named configurations under
   `river-dash-layout-configurations-v1`, separate from the active autosave.
   It also handles versioned single-layout JSON import/export.
5. `dashboardLayout.ts` provides pure bounded movement, snapping, collision
   pushes, resize geometry, minimum sizes, and narrow-window packing.
6. `ModuleFrame` renders the shared panel shell. The feature module is
   responsible for its own content layout and internal overflow.

During dragging, `findMoveAffectedModules()` marks neighbors that would
change and snap targets only when the snap is actually applied. During
resizing, `findChangedNeighborIds()` compares the baseline layout with the
live result. Highlighting stops after the interaction ends.

## Creating and removing panels

Operators and viewers start with layout editing unlocked. Open the console menu
using **Shift+M** and use the **Modules** group to add or remove any panel. Every module has an
X in its header; it is enabled when the layout is unlocked. Graph and telemetry panels support up to eight
independent instances each; the other four panel types have one instance each.
The dashboard can be empty. The menu remains available to restore panels or
reset the layout.

Graph and telemetry settings are keyed by instance ID (`graphs`, `graphs-1`,
etc.). Removing and re-adding an ID starts it with default settings. A named
layout saved beforehand can restore the former arrangement and settings.

The active layout stores the set of present module IDs and their geometry in
`river-dash-layout-v1`. Missing IDs mean the modules were removed. Older full
layouts remain valid, and Reset layout restores the original six panels.
`MODULE_CATALOG` defines available types and instance limits; the canvas renders
those registered kinds. Responsive packing iterates only the present IDs.

## Separate module windows

Operators and viewers can use the pop-out arrow in any module header, even with layout
editing locked. The module occupies a separate browser window and its original
rectangle is reserved as a dock placeholder. Select Dock in either window or
close the detached window to return it. The browser controls the window's
position and size. A blocked popup leaves the module docked and displays an error.

Detached modules open with their header hidden. Focus the detached window and
press **Shift+H** to restore or hide the header. The browser window title
identifies the module and data source. Docking restores the normal module header.

Dashboard fullscreen does not close or dock detached modules. Use Show window
in the dock placeholder to request focus for a detached window, or place it on
another monitor before entering fullscreen. Browsers may ignore focus requests
or exit fullscreen when another window takes focus; web applications cannot
force native windows to stay above fullscreen. Native title and address bars
remain under browser control.

`ModuleWindow` moves a stable React portal container between documents, copying
styles into the same-origin window. The module retains its provider, React
state, and subscriptions; no second console or stream is created. Detached
windows close when their module is removed or the parent console is unloaded.
A layout load/reset keeps windows for IDs still present and closes removed IDs.
Pop-out state is session-only; layouts store docked geometry, not desktop window
positions. Detaching a module does not change stand-control permissions.

**CSS minimums are not geometry constraints.** The engine and `FloatingModule`
share minimum sizes; adding a minimum CSS width alone does not restrict a
resize. The canvas may scroll vertically when added modules cannot fit.

## Geometry invariants

1. Panels stay within available bounds and maintain at least 16 px separation.
2. Both the engine and `react-rnd` must enforce compatible minimum sizes.
3. The edge opposite a resize handle remains anchored. Growing may shrink
   neighbors to their minimums and/or push them away.
4. A failed operation does not commit a partially updated neighbor chain.
5. Continuous resize calculations use the snapshot captured at resize start.
6. Narrow windows first resize panels proportionally (subject to their minimum
   sizes), then repack into vertically scrollable rows if needed. The surface
   has a 420 px minimum width, so extremely narrow areas may scroll horizontally.
7. Responsive scaling/packing does not overwrite a saved wider layout unless
   the user commits an edit. The saved `referenceWidth` records the editing
   viewport so committed narrow layouts are not scaled again on the next render
   or when reloaded; older saved layouts without it use the desktop reference.
8. Only committed layouts are persisted in `localStorage`, checked on load;
   Reset layout restores defaults when editing is unlocked.

## Named layout configurations

Open the console menu (`Shift+M`) and use **Saved layouts** to save a name,
load an existing configuration, export it as a JSON file, import JSON, or delete
an unwanted configuration. Deletions ask for confirmation; duplicate names
(case-insensitive) are rejected. Loading requires layout editing to be unlocked,
while saving an existing arrangement or importing a preset is allowed when
locked. The **Reset layout** command changes only the active geometry, not
named configurations.

Saved configurations contain the current set of
module IDs, CSS-pixel geometry, reference width, per-instance graph and
telemetry settings, and status bar placement (`statusBarPosition`: `"top"` or
`"bottom"`). Older configurations without placement preserve the current
position. Loading a configuration restores its placement and persists it as
the active browser preference. Status bar visibility remains session-only.
Configurations do not store real-time data, login state or menu-button settings.
The active layout, named configurations, per-module settings, and status bar placement
are stored in this browser's `localStorage`, separately for operator and viewer roles.
Operator keys remain unchanged; viewer keys use a `:viewer` suffix. Viewer accounts
sharing the same browser profile and origin share those preferences. They are not
server-side or account-synchronized settings. Use Export/Import JSON to move layouts
between browsers or roles. A maximum of 30 named layouts per role is supported.

Loading validates registered module types and instance limits, rejects unknown IDs, checks all rectangles and denies overlapping or
out-of-bounds geometry. It also validates settings IDs and applies settings
after newly added components have mounted. Responsive packing stays separate
from committed geometry, allowing configurations to be loaded on narrow screens
without overwriting desktop positions until edited.

## Validation for the MVP

`dynamicModules.test.ts` tests adding, removing, narrow packing, validation,
and named-layout round-tripping. `layoutConfigurations.test.ts` contains tests for parsing, persistence,
name collisions, JSON round-trip, size limits, and responsive preservation.
Run `npm run test:layout -w @river-dash/webconsole` from `frontend/`
with platform-appropriate dependencies installed. Manual browser
verification remains necessary for drag/resize and menu interactions.

From the webconsole workspace, run `npm run build` and `npm run lint` after
installing dependencies. Manually exercise each resize handle, snapping and
glow, crowded pushes, lock mode, window narrowing, scrolling, reload/restore,
and Reset layout before merging.

For a complete feature example and CSS ownership table, see
[`MODULE_DEVELOPER_GUIDE.md`](../../../../../MODULE_DEVELOPER_GUIDE.md).
