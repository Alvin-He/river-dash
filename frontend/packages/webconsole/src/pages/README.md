# Entry pages

`StandConnectionPage/` lets the user submit stand endpoints or choose Live or
Demo mode. `DashboardPage/` owns the dashboard and its page-level interactions.
`App.tsx` owns startup and provider selection; no authentication routing is used.

Endpoint submission records a request; the separate connection reports show
what the backend has most recently reported. See the package
[`README.md`](../../README.md).
