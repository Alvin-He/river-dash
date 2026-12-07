# River Dash webconsole

React, TypeScript, Vite, and `react-rnd` frontend for the NILE test-stand dashboard.

## Run locally

From `frontend/`, install dependencies with `npm install` and build the GDT
workspace before the webconsole (its imports resolve to compiled files):

```sh
npm run build -w @river-dash/global-data-source
npm run dev -w @river-dash/webconsole
npm run build -w @river-dash/webconsole
npm run lint -w @river-dash/webconsole
```

During development, `/login` provides a mock sign-in and `/dashboard` shows the console. The mock authentication behavior and its security limitations are documented in [AUTH_DEVELOPMENT.md](./AUTH_DEVELOPMENT.md).

## Remote viewing

The local operator can enable a temporary Cloudflare viewer link on macOS,
Windows, or Linux hosts. See [Cloudflare Quick Tunnel setup](./CLOUDFLARE_TUNNEL.md)
for automatic installation, manual fallbacks, and viewer access restrictions.

## Dashboard modules and layout

`src/components/DashboardCanvas/DashboardCanvas.tsx` registers visible modules. Layout geometry, snapping, and resize constraints are implemented in `src/layout/dashboardLayout.ts` and orchestrated by `src/layout/useDashboardLayout.ts`.

- [Module authoring](./src/modules/README.md)
- [Shared component contracts](./src/components/README.md)
- [Layout behavior and registration](./src/layout/README.md)
- [Repository-wide module developer guide](../../../MODULE_DEVELOPER_GUIDE.md)

The dashboard fills its browser window. Its default geometry uses a 1920 × 1080 reference; smaller windows adapt panel sizes and reflow when minimum panel dimensions require it.
Navigation is in the status bar menu (`Shift+M`). Operators and viewers start with layout editing unlocked, can add or remove any module, and use the pop-out arrow in a module header to open it in a separate browser window. Closing the window docks the module again. The header X removes modules when layout editing is unlocked. Detached modules open without a header; press Shift+H in the window to toggle it. Detached windows remain open when the dashboard enters fullscreen, but their visibility is controlled by the browser and OS. Named layouts, active geometry, module settings, and status bar placement are browser-local and separated by role. Viewers cannot issue stand commands or operate the simulator.

The default local operator session opens the **Connect to NILE** screen, which displays the configured telemetry and command endpoints and their latest connection reports. Select **Open live dashboard** to monitor the stand, even if a connection is not yet reported, or **Open demo mode** to use the simulator. The console menu provides the same mode switch and a way to reopen the connection screen. An explicit `?telemetrySource=demo` URL bypasses the connection screen. Remote viewers continue to sign in and enter the dashboard directly. The backend must have the stand endpoints configured for live data to arrive; the browser connection remains read-only.
The time-series graph and telemetry table share a data provider. See
[Dashboard data inputs](../../../DATA_SOURCES.md) for local GDT setup.
The graph supports editable axes, pan and zoom, and per-measurement trace
settings. Named layouts include graph preferences. See
[Graph controls](../../../GRAPH_CONTROLS.md).

## Fullscreen

On `/dashboard`, the console menu's **Full screen** button requests fullscreen for the dashboard. **Exit full screen** or **Esc** returns to the windowed view. The button is disabled if the browser does not expose the Fullscreen API, and the interface displays an error if the request fails. Fullscreen changes viewport sizing but does not reset the committed module layout.
