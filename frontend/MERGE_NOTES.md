# Frontend-only integration

This integration patch is based on the supplied frontend-combo snapshot and modifies only frontend/. It does not bring in backend-setup itself: perform the Git merge separately, preserving backend-setup as the source of truth for backend/ and frontend-combo as the starting point for frontend/. The archives contain no Git history. No commits or pushes were made.

## Frontend changes
- Preserve frontend-combo dashboard layout, drag/resize, telemetry and graph behavior, auth, local/remote roles and viewer gateway.
- Retain backend-setup P&ID viewer and network protocol/GDT updates, combined with frontend-combo's receive-batch regression fix. P&ID sample bindings are not verified against the stand.
- HTTP proxy defaults to http://127.0.0.1:9090; RIVER_DASH_BACKEND_URL still overrides it. The optional direct stream uses ws://127.0.0.1:9090/stream/ws and RiverDash.pubsub.v1.
- WebSocket is disabled by default. For isolated simulation only, a local operator page on port 5173 or 4173 can opt in with ?experimentalStream=1. Do not expose backend port 9090 to viewers or other untrusted hosts; its unchanged stream is not an authenticated boundary. Remote and dedicated tunnel-viewer pages do not connect. Existing controls and charts remain simulated; no real stand command integration is added.
- Old generated viewer build omitted from the ZIP; regenerate it locally. The patch excludes generated viewer assets, runtime tunnel state, and TypeScript build caches.

## Existing backend blockers (left unchanged)
- backend/Cargo.toml repeats tower-http.
- backend/src/main.rs defines LOG_TAG, FILE_TARGET, TERM_TARGET and TARGET twice; it references tasks without declaring that module, and mixes data_stream::replication::ReplicationServer with stream::replication::ReplicationServer.
- Startup also attempts to connect to 127.0.0.1:9090 as the stand while declaring 0.0.0.0:9090 as its listener. The backend owner must resolve the port arrangement.
- The backend binds to all interfaces, not loopback. Use an isolated development environment; frontend access restrictions cannot secure direct backend access.

## Verification
- The integration patch changes no files outside frontend/. It was checked and applied against the supplied frontend-combo snapshot. The actual Git merge and backend tree must be verified in the local repository.
- The frontend lockfile comes from frontend-combo and needs regeneration for the added local P&ID package and its dependencies. Run npm install from frontend/ before building; do not use npm ci until the lockfile is refreshed.
- Full frontend type-check/build/tests and Rust compilation were not verified in this environment (dependencies unavailable; Cargo absent). After the backend owner resolves its blockers, run frontend tests and integration tests with a simulated stand only.

```sh
cd frontend
npm install
npm run build -w @river-dash/global-data-source
npm run build -w @river-dash/webconsole
npm test
```
