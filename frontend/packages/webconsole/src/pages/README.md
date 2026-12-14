# Entry pages

`EntryScreen/` provides the shared branded form shell, `LoginPage/` handles
viewer sign-in, and `StandConnectionPage/` lets the local operator submit stand
endpoints or choose Live or Demo mode. `DashboardPage/` owns the authenticated
dashboard and its page-level interactions. `auth/useAuthentication.ts` resolves
browser access state; `App.tsx` routes to the corresponding page.

Endpoint submission records a request; the separate connection reports show
what the backend has most recently reported. See the package
[`README.md`](../../README.md) and the authentication notes in
[`AUTH_DEVELOPMENT.md`](../../../../../docs/AUTH_DEVELOPMENT.md).
