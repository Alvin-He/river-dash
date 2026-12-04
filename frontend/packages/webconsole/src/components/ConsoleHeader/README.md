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
- Dock and visibility are session preferences, reset on reload, and do not
  affect viewer/operator access or saved layout configuration.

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

## Stand connection

Live operator sessions include a read-only **Stand connection** group. It
shows the configured telemetry and command destinations separately from their
last-reported connection states. Missing reports are shown as Not reported or
Unknown, and cached addresses are cleared on browser disconnect. Simulation and
viewer sessions do not show this group.

The group consumes the selected provider's status snapshot. Destinations are
configured in the backend's process environment, not by the menu. See
[stand connection configuration](../../../../../../DATA_SOURCES.md#stand-connection-configuration).
Browser address writes are not supported by the read-only transport.

## Saved layouts

The **Saved layouts** group appears when optional `onSaveConfiguration` and
`onLoadConfiguration` callbacks are supplied for a non-viewer session. An
operator can enter a name, save the currently committed geometry, load a named
configuration (only when unlocked), download JSON, import JSON, or delete a
preset. The menu itself does not access browser storage, import geometry, or
assume an authentication scheme: `App.tsx` supplies those operations via
`layoutConfigurations.ts` and `DashboardCanvas`'s imperative layout handle.

`layoutConfigurations` and `layoutMessage` display saved items and feedback;
`onDeleteConfiguration`, `onExportConfiguration`, and `onImportConfiguration`
are optional. Viewers do not see these controls. Client-side hiding is a UI
measure only; a future auth-enabled implementation must separately enforce
appropriate authorization and scope stored layouts to accounts if required.
