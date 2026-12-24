# Console menu

`ConsoleMenu` is mounted inside the horizontal `StatusBar`. The trigger uses
reserved bar space, while the menu overlays the canvas inward from the dock.
When the bar is hidden, there is no floating icon or reserved space; Shift+M
still opens the menu from the top-right corner.

## Dashboard interactions

- Click the menu icon or press **Shift+M** to open/close the menu.
- Press **Escape** or click outside to close it. Escape is not prevented, so
  browsers can still exit fullscreen normally.
- **Status bar** offers Hide/Show and Dock at top/bottom. **Shift+S** toggles the
  bar even when it is hidden. Both shortcuts ignore typing/editing targets and
  work in dashboard contexts.
- Layout reset remains disabled while layout editing is locked. Fullscreen
  remains disabled when unsupported by the browser.
- Status bar placement persists across reloads and is included in named and
  exported layout configurations. Visibility is session-only. Neither changes
  access.

## Access and status

`App.tsx` supplies layout and fullscreen callbacks. The menu does
not import authentication or controller code.

- `onOpenConnection` opens stand connection configuration.
- `statusLabel` accepts an optional authoritative, noninteractive label.

Operational status belongs to the [status bar](../StatusBar/README.md); a
persistent critical-alarm surface remains a separate requirement. Telemetry
rates must be based on verified declarations rather than hardcoded labels.

## Saved layouts

The **Saved layouts** group appears when optional `onSaveConfiguration` and
`onLoadConfiguration` callbacks are supplied. Users can enter a name, save the currently committed geometry, load a named
configuration (only when unlocked), download JSON, import JSON, or delete a
preset. The menu itself does not access browser storage, import geometry, or
assume an authentication scheme: `App.tsx` supplies those operations via
`layoutConfigurations.ts` and `DashboardCanvas`'s imperative layout handle.

`layoutConfigurations` and `layoutMessage` display saved items and feedback;
`onDeleteConfiguration`, `onExportConfiguration`, and `onImportConfiguration`
are optional. Layout editing starts unlocked. Layout preferences are stored
locally; the menu also provides stand commands and connection configuration.
