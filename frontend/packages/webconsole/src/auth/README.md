# Authentication helpers

This folder contains the webconsole's browser-side access and session helpers.
`authApi.ts` calls the backend access, setup, login, and logout routes and
provides the authenticated fetch wrapper. `sessionToken.ts` stores and expires
the browser session token and notifies the app when it expires. `devCookie.ts`
supports local development, while `mockAuth.ts` supplies test/development
authentication behavior.

The app-level access flow is in `../App.tsx`. Browser role checks only shape
the UI; they do not replace backend authorization. See
[`AUTH_DEVELOPMENT.md`](../../AUTH_DEVELOPMENT.md) for local-auth behavior and
its limits.
