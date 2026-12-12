# Entry pages

These pages are the webconsole's pre-dashboard screens. `EntryScreen/`
provides the shared branded form shell, `LoginPage/` handles viewer sign-in,
and `StandConnectionPage/` lets the local operator submit stand endpoints or
choose Live or Demo mode. `App.tsx` owns access checks and decides which page
or dashboard provider to render.

Endpoint submission records a request; the separate connection reports show
what the backend has most recently reported. See the package
[`README.md`](../../README.md) and the authentication notes in
[`AUTH_DEVELOPMENT.md`](../../AUTH_DEVELOPMENT.md).
