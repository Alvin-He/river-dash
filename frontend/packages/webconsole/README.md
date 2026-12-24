# River Dash webconsole

React, TypeScript, Vite, and `react-rnd` frontend for the NILE test-stand dashboard.

## Run locally

From `frontend/`, install the committed dependency set with `npm ci` and build the GDT
workspace before the webconsole (its imports resolve to compiled files):

```sh
npm run build -w @river-dash/global-data-source
npm run dev -w @river-dash/webconsole
npm run build -w @river-dash/webconsole
npm run lint -w @river-dash/webconsole
```

Named dashboard layouts are stored locally in the browser. Backend `/api/configs`
routes are separate server-side configuration endpoints.

## Dashboard modules and layout

`src/components/DashboardCanvas/DashboardCanvas.tsx` registers visible modules. Layout geometry, snapping, and resize constraints are implemented in `src/layout/dashboardLayout.ts` and orchestrated by `src/layout/useDashboardLayout.ts`.

- [Module authoring](./src/modules/README.md)
- [Shared component contracts](./src/components/README.md)
- [Layout behavior and registration](./src/layout/README.md)
- [Repository-wide module developer guide](../../../docs/MODULE_DEVELOPER_GUIDE.md)

The dashboard fills its browser window. Its default geometry uses a 1920 × 1080 reference; smaller windows adapt panel sizes and reflow when minimum panel dimensions require it.
Navigation is in the status bar menu (`Shift+M`). Layout editing starts unlocked. Every catalog panel can be added and removed; graph and telemetry panels can also have multiple instances, while other panel types are limited to one instance. Use the pop-out arrow in a module header to open it in a separate browser window. Closing the window docks the module again. The header X removes a panel when layout editing is unlocked. Detached modules open without a header; press Shift+H in the window to toggle it. Detached windows remain open when the dashboard enters fullscreen, but their visibility is controlled by the browser and OS. Named layouts, active geometry, module settings, and status bar placement are browser-local.

The connection flow configures telemetry and command endpoints and shows the backend's latest connection reports. Enter a host and port (DNS, IPv4, or bracketed IPv6). Submitted addresses are not proof of an established connection; the latest backend report is displayed separately. Choose **Live** to monitor and control the stand or **Demo** to use the simulator. Live data depends on the backend connection.
The telemetry table and graph configure whole GDT topics and subscribe directly
to their resolved topic handles. `DashboardCanvas` receives provider origin
metadata for source labels. See [Dashboard data inputs](../../../docs/DATA_SOURCES.md)
for Live and Demo provider behavior.
The graph supports editable axes, pan and zoom, and per-measurement trace
settings. Named layouts include graph preferences. See
[Graph controls](../../../docs/GRAPH_CONTROLS.md).

## Fullscreen

On `/dashboard`, the console menu's **Full screen** button requests fullscreen for the dashboard. **Exit full screen** or **Esc** returns to the windowed view. The button is disabled if the browser does not expose the Fullscreen API, and the interface displays an error if the request fails. Fullscreen changes viewport sizing but does not reset the committed module layout.
