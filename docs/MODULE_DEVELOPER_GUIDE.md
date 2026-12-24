# River Dash — Dashboard module developer guide

This guide documents the current webconsole module architecture: how to add a module, what `ModuleFrame` expects, how geometry and sizing work, styling ownership, placeholder modules, and graph tick intervals.

Relevant source root: `frontend/packages/webconsole/src/`.

## 1. How the dashboard fits together

```text
App.tsx (dashboard route, edit lock/reset state)
  ├─ StatusBar (stand status, pending commands, error log)
  │    └─ ConsoleMenu (layout, data source, fullscreen, account controls)
  └─ DashboardCanvas (visible module registration, measures viewport)
       ├─ useDashboardLayout (committed/live/preview geometry, persistence)
       │    └─ dashboardLayout.ts (pure collision/snap/resize/fit helpers)
       └─ FloatingModule (react-rnd: drag/resize events, x/y/width/height)
            └─ ModuleWindow (dock/popup lifecycle and shared actions)
                 └─ Feature module (domain content; e.g., TelemetryModule)
                      └─ ModuleFrame (visual shell, header/drag grip, status, actions, glow class)
                           └─ Feature content (layout, scrolling, data rendering)
```

`ModuleFrame` is not the movable/resizable element. `FloatingModule` wraps each feature module and owns `react-rnd`. `ModuleFrame` provides a standard appearance and a header marked with the `drag-handle` class. `FloatingModule` tells `react-rnd` to drag by that class, and prevents drag initiation on buttons, inputs, selects, textareas, and `[data-no-drag]` elements.

The layout hook, not the individual feature module, determines geometry, affected-neighbor highlights, save/restore, and reset. The geometry implementation is in `src/layout/dashboardLayout.ts`.

## 2. Add a module: concrete steps

Example name: `ValveControlModule`, with layout ID `valves` (the ID must be unique and consistent).

1. Add `src/modules/valve-control/ValveControlModule.tsx` and an optional CSS Module; export the component from `src/modules/valve-control/index.ts`.
2. Render feature content inside `ModuleFrame`. The feature module does **not** create a `FloatingModule`, handle drag events, or calculate its own panel x/y/width/height.
3. Add a default geometry entry to the `defaults` object near the top of `src/layout/dashboardLayout.ts`:

   ```ts
   valves: { x: 0, y: 672, width: 340, height: 260 },
   ```

   Choose initial coordinates that do not overlap existing modules. Add the
   kind, display label and instance limit to `MODULE_CATALOG`; `moduleIds`
   is derived from the catalog.

4. Specify per-kind geometry minima in `MIN_WIDTH_BY_MODULE` and/or
   `MIN_HEIGHT_BY_MODULE` only if the default 260 × 150 px is insufficient.
5. Import the feature in `DashboardCanvas.tsx` and add its renderer to the
   shared module loop (for a singleton, `renderOperationalPanel`). The loop
   owns `FloatingModule`, `ModuleWindow`, layout callbacks and header actions.
   The feature receives data and `isAffected` through its own props.
6. Document the feature and its data source in `src/modules/README.md`.
7. Verify minimum-size rendering, drag/resize, add/remove, and pop-out/dock.

Saved layouts preserve their module membership. Older layouts without a newly
registered kind remain valid; operators and viewers can add it from the Modules menu or
reset to the default arrangement.

## 3. `ModuleFrame` contract

Source: `src/components/ModuleFrame/ModuleFrame.tsx`.

| Prop                                                | Required? | Meaning                                                                      |
| --------------------------------------------------- | --------- | ---------------------------------------------------------------------------- |
| `children: ReactNode`                               | Yes       | Feature content rendered inside the padded `.content` element.               |
| `title: string`                                     | Yes       | Text in the standard, draggable module header.                               |
| `status?: "live" \| "idle" \| "warning" \| "error"` | No        | Color category used **only when** `statusLabel` is supplied; default `idle`. |
| `statusLabel?: string`                              | No        | Optional status text shown in the header.                                    |
| `actions?: ReactNode`                               | No        | Optional header controls (buttons, etc.).                                    |
| `className?: string`                                | No        | Additional CSS class on the outer `<section>`; used for the affected glow.   |

**Children do not have to be flex containers or independently resizable.** `ModuleFrame`'s outer element is a 100%-height column flex container. Its content wrapper is `display: flex; flex: 1; min-height: 0; overflow: hidden; padding: 8px`. Children must fit the space made available, usually by using their own flex/grid layout with `min-width: 0` / `min-height: 0` where appropriate. For a feature needing a scrollable list or table, make that feature's internal region scrollable (`overflow: auto`), because the shared content wrapper clips overflow rather than scrolling it.

Example feature implementation:

```tsx
import { ModuleFrame } from "../../components/ModuleFrame";
import styles from "./ValveControlModule.module.css";

export function ValveControlModule({
	isAffected = false,
}: {
	isAffected?: boolean;
}) {
	return (
		<ModuleFrame
			title="Valve controls"
			className={isAffected ? "affected-module" : ""}
		>
			<div className={styles.content}>Control UI goes here</div>
		</ModuleFrame>
	);
}
```

```css
/* Example feature-owned inner layout, not a required ModuleFrame child type. */
.content {
	display: flex;
	flex: 1 1 auto;
	min-width: 0;
	min-height: 0;
	overflow: auto;
}
```

`isAffected` is **not** a prop of `ModuleFrame` and is **not** automatically injected into feature modules. Current modules receive `isAffected` from `DashboardCanvas` and translate it into `className="affected-module"` on the frame. The global rule for that class is in `ModuleFrame.effects.css`. Do not add the glow class unconditionally: the layout hook computes which neighbors/snap anchors should glow; the active dragged module is not highlighted by that mechanism.

## 4. Module APIs, data, and sizing

### API available to a feature module

There is **no dedicated layout context or resize API** exposed by `ModuleFrame` to its children. The public `ModuleFrame` surface is the props table above. `FloatingModule` receives callbacks from `useDashboardLayout` via `DashboardCanvas`; feature components don't currently receive those callbacks, panel dimensions, resize direction, or a `setMinSize` function.

Feature modules can use normal React props/hooks and feature-specific data
logic. `TelemetryModule`, `TimeSeriesGraphModule`, and the P&ID path receive the
selected provider's GDT `table` from `DashboardCanvas`; Live uses the shared GDT
singleton and Demo uses its own local table. Data consumers resolve and
subscribe directly to whole topic handles, using `data/gdt/topicSubscription.ts`
for the shared native-event and saved-alias helper. There is no application
binding hub and no late-topic discovery. Modules do not receive `readings` or
`series` props. `DashboardCanvas` does not subscribe to telemetry updates.
`ModuleFrame` does not supply data. See [Data source integration](DATA_SOURCES.md)
for v2 topic behavior and provider selection.

### Where constraints actually live

- `dashboardLayout.ts`: `MIN_WIDTH`, `MIN_HEIGHT`, the per-ID maps `MIN_WIDTH_BY_MODULE` / `MIN_HEIGHT_BY_MODULE`, and exported `minWidthFor(id)` / `minHeightFor(id)` enforce **geometry-engine minimums**.
- `DashboardCanvas.tsx`: passes module minimum widths and heights into the relevant `FloatingModule` instances.
- `FloatingModule.tsx`: passes `minWidth` / `minHeight` to `react-rnd`; default props are 260 px and 150 px.
- `ModuleFrame.module.css` and feature CSS: determine only **internal presentation and overflow**, not the geometry engine's allowed bounds.

There is currently **no module-specific maximum-size API**. Resizes are limited by the available surface, opposite-edge anchoring, collision rules, and any surrounding modules. Adding `min-width` / `min-height` in child CSS does **not** update the geometry engine or `react-rnd` minimums, so the child may overflow or be clipped even while the module is still considered a valid size.

Make constraints consistent in both places (layout engine + `FloatingModule`). Keep hard minimums as small as the module can use without hiding essential operator controls or status information.

## 5. CSS and behavioral responsibility boundaries

| Owner                                             | Responsibility                                                                                | Avoid putting here                                 |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| `src/styles/tokens.css` and console/global styles | Shared color tokens, typography, resets and dashboard defaults                                | Module-specific widget layouts                     |
| `DashboardCanvas.module.css`                      | Scrolling canvas and relative module surface                                                  | Feature content or per-module border designs       |
| `FloatingModule.tsx` / `.css`                     | Absolute positioning, draggable handles, panel size constraints and event bridging            | Telemetry or domain controls                       |
| `ModuleWindow`                                    | Separate browser window, dock placeholder and shared lifecycle actions                        | Stand providers or feature data                    |
| `ModuleFrame.module.css` / `.effects.css`         | Consistent shell, title bar, drag handle, status and glow                                     | Per-feature scrolling or data formatting           |
| Feature `*.module.css`                            | Internal flex/grid structure, scroll regions, responsive content and feature-specific visuals | Absolute canvas positioning or global drag handles |
| `dashboardLayout.ts`                              | Pixel geometry, snapping, collisions, bounds and minimum-size rules                           | React state, CSS and data fetching                 |
| `useDashboardLayout.ts`                           | Interaction preview/commit, browser-local layout persistence                                  | Feature UI rendering                               |

For action controls inside a header, use standard interactive elements (already exempted from drag) and the `[data-no-drag]` marker where appropriate. Keep module content presentation responsive to container size rather than viewport assumptions.

**Drag/glow behavior:** During a move preview, `findMoveAffectedModules` calculates changed neighbors and an actual snap anchor when the snap is applied. Merely being nearby does not cause a glow. During resize, `findChangedNeighborIds` compares the starting geometry with live geometry. `DashboardCanvas` passes each module's membership in `affectedModuleIds` to the feature module.

**Save behavior:** A successful drag or resize completion persists the committed layout under `river-dash-layout-v1` in `localStorage`. Preview-only positions are not persisted. Named layouts also store module membership, per-instance settings and status bar placement. Separate browser windows are session-local. The default full dashboard uses a 1920 × 1080 (16:9) reference; narrower viewports proportionally shrink module geometry before reflow is necessary. This viewport-derived scaling/packing does not overwrite the wider committed layout unless an interaction is committed there. Committed narrow-window edits save their reference width to prevent repeated scaling after reload.

## 6. What `PlaceholderModule` is for

`src/modules/placeholder/PlaceholderModule.tsx` represents features unavailable for the selected provider or access role. It happens to show the bare minimum `ModuleFrame` usage and affected-glow forwarding, but it is **not intended to be the complete integration example**. Use `TelemetryModule` for scrollable data content and `TimeSeriesGraphModule` for a resize-sensitive visual component.

## 7. What is a "nice interval"?

`getNiceInterval(rawInterval)` is a private helper in `src/modules/time-series-graph/graphMath.ts` (not a React component, public API or type). It rounds the desired **Y-axis tick interval upward** to a readable step. The preferred normalized steps are `1, 2, 2.5, 5, 10` times a power of ten. For example, a desired interval of 3.7 becomes 5; a desired interval of 0.13 becomes 0.2. `getGraphScale()` uses that result to produce legible Y-axis tick positions that include zero and cover the visible data range. Time-axis tick selection uses the separate `getTimeInterval()` helper.

## 8. Current limitations and manual review

- Module registration remains centralized; module membership is managed through the layout hook.
- Geometry limits are configured centrally, not per-module dynamically.
- Saved layouts preserve registered module membership. Add new module types to the catalog and canvas renderer; existing saved layouts remain valid without the new panel.
- The layout's narrow-screen minimum width is 420 px, so very narrow browser areas can scroll horizontally as well as vertically.
- Run `npm run test:layout`, `npm run build`, and `npm run lint` in the webconsole workspace. Layout tests cover module membership, geometry, configuration validation, and shortcut matching. Manually verify dragging, resizing, split-screen and native window stacking on the target browser and OS.

See also `src/modules/README.md`, `src/components/README.md`, `src/layout/README.md`, and `MOVING_RESIZING_SWEEP.md`.
