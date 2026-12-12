# Backend source

The Rust service starts in `main.rs`. Startup creates the per-run log
directory, opens SQLite, initializes the topic registry and stand clients,
then serves the Axum API and WebSocket stream on `127.0.0.1:9090`.

## Folders

- `intake/` receives NILE telemetry, handles command topics, and publishes
  status and command logs.
- `topics/` owns the backend topic registry and stream-log support.
- `stream/` defines replicated topic schemas and browser WebSocket delivery.
- `tasks/nile_client_receive.rs` is a legacy, unreferenced stream-client
  prototype. The running service receives telemetry through
  `intake/nile_stand.rs`; the file under `tasks/` is not compiled into the
  backend binary.
- `sql/` contains database setup, API handlers, authentication, and account,
  session, and saved-configuration operations.
- `run_dir.rs` selects the generated per-run log directory.

The frontend workspace and protocol context are described in
[`docs/ARCHITECTURE.md`](../../docs/ARCHITECTURE.md). Database tables and
runtime path behavior are documented in [`backend/database/README.md`](../database/README.md).
