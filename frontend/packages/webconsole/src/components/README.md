# Shared components

Reusable dashboard components provide a shared shell and interaction surface;
feature modules in `../modules/` supply domain content and its internal styling.

## Shared UI primitives

- `ui/ConsoleButton` — compact native button styles for module actions, P&ID
  icon-like actions, and settings controls. Use native button props and provide
  an accessible name for icon-only actions. Its styles belong to the component;
  callers should use a named variant and reserve `className` for local sizing or
  layout adjustments.
- `ui/SettingsSection` — semantic fieldset/legend shell for grouped settings.
  It owns the shared section spacing, border, and legend styling; feature
  modules continue to own the controls and their domain behavior.
- `ui/SettingsPanel` — labelled, non-modal shell for centered settings panels.
  `width` (`narrow`/`wide`) and `overflow` (`contained`/`panel`) select the
  supported layout behavior. The caller owns open state, portal mounting, and
  focus handling, and supplies the title and accessible close label.

Do not extract standalone style utilities just to share class strings. Keep a
style in the reusable component that owns the corresponding UI; module-specific
control and layout styling remains in the feature module.

## Responsibilities

- `StatusBar` — horizontal top/bottom status surface with backend stand connection,
  pending commands, and the latest error/critical log. It reserves space only when visible.
- `ConsoleMenu` — keyboard-accessible menu inside the status bar; overlays the
  canvas and provides layout/fullscreen controls, named layouts, and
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

- Shared theme tokens / global defaults: `../styles/tokens.css`, `../index.css`,
  and `../styles/consoleBase.css`. Tailwind v4 aliases are defined in
  `../index.css`; use semantic utilities such as `bg-console-panel` and
  `text-console-text-primary` for ordinary component styling. Shared font and
  recurring text-size utilities include `font-console`, `font-console-mono`,
  and the `text-console-*` roles.
- Shared shell, pages, menu, status bar, module chrome, window, and canvas use
  Tailwind utilities. Keep global/interaction selectors and specialized effects
  in CSS only when they are clearer there.
- `react-rnd` geometry and resize handles: `FloatingModule`.
- Common title, status, padding, and border: `ModuleFrame` utilities; the
  affected-module glow remains in `ModuleFrame.effects.css`.
- Feature-specific layout, state and scroll styling: Tailwind utilities in the
  feature component. The time-series SVG plot geometry is the current CSS
  exception in `../modules/time-series-graph/GraphPlot.module.css`. Do not set
  absolute canvas coordinates inside a feature module.

When adding conditional Tailwind styling, use complete literal class strings
or finite state-to-class maps so the Vite/Tailwind scanner can detect every
utility. Avoid splitting utility names into runtime fragments. Preserve
`drag-handle`, `floating-module`, `data-no-drag`, popup-window, and status data
hooks when changing markup; these are interaction contracts, not styling names
to remove casually.

The menu, status bar and detached headers share the Shift+letter shortcut
policy in `ConsoleHeader/keyboardShortcuts.ts`. Shortcuts ignore typing,
composition, repeats, and additional modifiers.

Interactive controls in the header (buttons/inputs) are excluded from drag;
use `[data-no-drag]` for other areas that must not begin dragging.

See `../layout/README.md` for the geometry lifecycle and
[`MODULE_DEVELOPER_GUIDE.md`](../../../../../docs/MODULE_DEVELOPER_GUIDE.md) for
an end-to-end registration example.
