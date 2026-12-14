# Authentication and remote access

This folder owns authentication and remote-access features. `authApi.ts` wraps
backend login and protected requests; `useAuthentication.ts` manages the
browser session flow; and `AuthenticatedConsole.tsx` owns provider startup for
an authenticated role. `accessRole.ts` defines role values shared by browser
and server code. `components/` contains viewer-account management.

- [`server/`](./server/) contains the Node-side access policy, Vite access
  gateway, and cookie normalization.
- [`tunnel/`](./tunnel/) contains the Cloudflare tunnel lifecycle,
  cloudflared management, its server endpoint, browser API, and remote-viewing
  controls.
- [`test/`](./test/) contains browser authentication scenarios. Server gateway
  and tunnel tests live alongside their implementations in `server/test/` and
  `tunnel/test/`.

Node-only modules are compiled through the package's Node TypeScript
configuration and excluded from the browser bundle. Browser role checks shape
the UI but do not replace backend authorization. See
[`AUTH_DEVELOPMENT.md`](../../../../../docs/AUTH_DEVELOPMENT.md) and
[`CLOUDFLARE_TUNNEL.md`](../../../../../docs/CLOUDFLARE_TUNNEL.md) for behavior and limits.
