# Console menu

`ConsoleMenu` is mounted inside the horizontal `StatusBar`. The trigger uses
reserved bar space, while the menu overlays the canvas inward from the dock.
When the bar is hidden, there is no floating icon or reserved space; Shift+M
still opens the menu from the top-right corner.

## Operator interactions

- Click the menu icon or press **Shift+M** to open/close the menu.
- Press **Escape** or click outside to close it. Escape is not prevented, so
  browsers can still exit fullscreen normally.
- **Status bar** offers Hide/Show and Dock at top/bottom. **Shift+S** toggles the
  bar even when it is hidden. Both shortcuts ignore typing/editing targets and
  are suspended during account management.
- Layout reset remains disabled while layout editing is locked. Fullscreen
  remains disabled when unsupported by the browser.
- Status bar placement persists across reloads and is included in named and
  exported layout configurations. Visibility is session-only. Neither changes
  viewer/operator access.

## Access and status

`App.tsx` supplies layout, fullscreen, and account callbacks. The menu does
not import authentication or controller code.

- `accessRole` controls visibility of layout editing and account management.
- `onManageAccounts` exposes viewer management to operators.
- `onSignOut` and `signingOut` control the sign-out action when available.
- `statusLabel` accepts an optional authoritative, noninteractive label.

Presentation-level access checks do not replace server-side authorization.
Operational status belongs to the [status bar](../StatusBar/README.md); a
persistent critical-alarm surface remains a separate requirement. Telemetry
rates must be based on verified declarations rather than hardcoded labels.

## Data source and module management

Live monitoring is the default. The **Data source** group switches to demo mode
or returns to live monitoring. Switching reloads the console; session-local
history and detached windows are not transferred. It does not change access roles.

Operators can unlock the layout to add or remove any registered module in the
**Modules** group. Pop-out and Dock actions are on each module header and remain
available while the layout is locked. See the [layout documentation](../../layout/README.md).

## Stand connection

Live operator sessions include a read-only **Stand connection** group. It
shows the configured telemetry and command destinations separately from their
last-reported connection states. Missing reports are shown as Not reported or
Unknown, and cached addresses are cleared on browser disconnect. Simulation and
viewer sessions do not show this group.

**Open connection screen** returns to the operator entry screen using the same provider and connection reports. The dashboard is unmounted while the screen is open; detached windows close and saved layouts remain available on return.

The group consumes the selected provider's status snapshot. Destinations are
configured in the backend's process environment, not by the menu. See
[stand connection configuration](../../../../../../DATA_SOURCES.md#stand-connection-configuration).
Browser address writes are not supported by the read-only transport.

## Saved layouts

The **Saved layouts** group appears when optional `onSaveConfiguration` and
`onLoadConfiguration` callbacks are supplied. Both operators and viewers can enter a name, save the currently committed geometry, load a named
configuration (only when unlocked), download JSON, import JSON, or delete a
preset. The menu itself does not access browser storage, import geometry, or
assume an authentication scheme: `App.tsx` supplies those operations via
`layoutConfigurations.ts` and `DashboardCanvas`'s imperative layout handle.

`layoutConfigurations` and `layoutMessage` display saved items and feedback;
`onDeleteConfiguration`, `onExportConfiguration`, and `onImportConfiguration`
are optional. Layout editing starts unlocked for both roles. Layout preferences
are stored locally and separately by role; these actions do not grant access to
stand commands, connection configuration, or viewer account management.
