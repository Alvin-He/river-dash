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

## Auth branch integration

The menu does not import authentication or controller code. `App.tsx` in the UI
branch passes the existing layout, fullscreen, and mock sign-out callbacks.
When bringing the auth branch forward, pass these optional props:

- `accessRole="viewer" | "operator"`: hides layout editing and account
  management for view-only sessions.
- `onManageAccounts`: adds **Viewer management** for operators only.
- `onSignOut`, `signingOut`: shows the existing sign-out action (supply only
  where the auth branch allows sign-out).
- `statusLabel`: displays an authoritative, noninteractive status label in
  the menu. **Actual hardware mode, safety status, and critical warnings
  should also stay persistently visible in a dedicated status surface, not
  solely in this menu.**

Do not restore the old `LIVE · 24.8 Hz` string: it was hardcoded in the UI
branch and does not represent verified telemetry. Likewise, `Shift+M` must not
interfere with operator text inputs, and presentation-level role checks do
not replace server-side authorization.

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
