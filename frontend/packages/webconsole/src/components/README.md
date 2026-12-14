# Shared components

Reusable dashboard components provide a shared shell and interaction surface;
feature modules in `../modules/` supply domain content and its internal styling.

## Responsibilities

- `StatusBar` — horizontal top/bottom status surface with backend stand connection,
  pending commands, and the latest error/critical log. It reserves space only when visible.
- `ConsoleMenu` — keyboard-accessible menu inside the status bar; overlays the
  canvas and provides layout/fullscreen/account controls, named layouts, and
  module membership and status bar visibility/docking. Live or Demo provider
  selection happens on the operator's connection screen before the dashboard opens.
  Shift+M recovers it when the bar is hidden.
- `DashboardCanvas` — viewport measurement, registration of visible panels,
  layout-hook wiring, and scrollable canvas. It does not implement geometry math.
- `FloatingModule` — `react-rnd` positioning and all eight resize handles;
  forwards preview/commit events to the layout hook. It is the **movable and
  resizable wrapper** for docked rectangles, not an overlapping floating panel
  or separate window. The geometry type belongs to `layout/dashboardLayout.ts`.
- `ModuleWindow` — moves one mounted module between the dashboard and a separate
  browser window; owns the dock placeholder, popup lifecycle and frame actions.
  Each popup owns its keyboard listener and close watcher, which are removed on
  docking. Detached header events do not initiate a drag of the dock placeholder.
- `ModuleFrame` — shared panel appearance, header/drag grip, status label,
  optional feature actions, shared module window actions and affected-neighbor glow. It **does not** implement
  dragging, resizing, snapping or persistence.

## `ModuleFrame` public interface

| Prop                                                | Required | Description                                                         |
| --------------------------------------------------- | -------- | ------------------------------------------------------------------- |
| `title: string`                                     | Yes      | Standard header text; header is the drag grip.                      |
| `children: ReactNode`                               | Yes      | Feature content inside the padded body.                             |
| `status?: "live" \| "idle" \| "warning" \| "error"` | No       | Status color; defaults to `idle`.                                   |
| `statusLabel?: string`                              | No       | Optional visible status label (no label means no status indicator). |
| `actions?: ReactNode`                               | No       | Optional header controls.                                           |
| `className?: string`                                | No       | Extra class on the outer panel, including `affected-module`.        |

The child content wrapper is `display: flex; flex: 1; min-height: 0;
overflow: hidden; padding: 8px`. Children may use flex, grid, SVG, or other
layouts; they don't have to be independently resizable. Feature authors should
make children shrink responsibly and own internal scroll regions. The frame
will clip content that exceeds the space available.

Feature modules receive no special context, dimension callback, or runtime
min/max-size setter from `ModuleFrame`. The currently implemented glow pattern
passes `isAffected` from `DashboardCanvas` to each feature, which supplies the
class `affected-module` to `ModuleFrame`. During a move, glow marks changed
neighbors and valid snap anchors; during resize, it marks changed neighbors.
Nearby panels that neither participate in a snap nor change geometry should
remain unlit.

## Styling ownership

- Shared theme tokens / global defaults: `../styles/tokens.css` and global CSS.
- Canvas sizing and scrolling: `DashboardCanvas.module.css`.
- `react-rnd` geometry and resize handles: `FloatingModule`.
- Common title, status, padding, border and glow: `ModuleFrame.module.css`
  and `ModuleFrame.effects.css`.
- Feature-specific layout, data styling and scroll regions: each feature's
  CSS Module. Do not set absolute canvas coordinates inside a feature module.

The menu, status bar and detached headers share the Shift+letter shortcut
policy in `ConsoleHeader/keyboardShortcuts.ts`. Shortcuts ignore typing,
composition, repeats, and additional modifiers.

Interactive controls in the header (buttons/inputs) are excluded from drag;
use `[data-no-drag]` for other areas that must not begin dragging.

See `../layout/README.md` for the geometry lifecycle and
[`MODULE_DEVELOPER_GUIDE.md`](../../../../../docs/MODULE_DEVELOPER_GUIDE.md) for
an end-to-end registration example.
