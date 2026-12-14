# Release bundle

Run `./create_dist` from the repository root to build the production webconsole
and optimized Rust server. The script creates:

```text
dist/
├── frontend/   # Static webconsole build
├── server      # Optimized backend executable
└── .river-dash-dist-manifest
```

The frontend is built with the frontend workspace production build. The backend
is built with `cargo +nightly build --locked --release`. The bundle contains no
SQLite database or run logs.

## Runtime data

The server binds to `127.0.0.1:9090`. SQLite and logs are created relative to
the process working directory, not relative to the executable. Run the server
from a writable state directory outside the release bundle, for example:

```sh
mkdir -p /var/lib/river-dash
cd /var/lib/river-dash
/path/to/dist/server
```

This creates `database/data.db` and `log/log_<unix seconds>/` in that state
directory. Back up and protect that directory as application data.

## Hosting requirements

The Rust server does not serve the frontend files. A static host must serve the
contents of `dist/frontend/`, and the host or a local gateway must proxy the
frontend API and WebSocket requests to the loopback backend. The release bundle
does not include the Vite access gateway used by development and preview
workflows; the production gateway must preserve its viewer/write restrictions,
cookie handling, WebSocket policy, and header checks. In addition, the current
backend accepts WebSocket origins only from the local Vite development and
preview origins; a different deployment origin will be rejected until the
backend origin policy is deliberately configured for it. Do not expose port
9090 directly to untrusted networks.

The bundle therefore provides release frontend and backend artifacts, but it
does not configure a production static host, reverse proxy, TLS, or access
gateway. Treat those as deployment infrastructure requirements before offering
remote access.

## Rebuilding

`create_dist` assembles a fresh bundle in a temporary directory, then publishes
it as `dist/`. It only replaces an existing bundle carrying its generated
manifest, and refuses to remove a bundle that contains database or log data.
Move or back up any unrecognized `dist/` contents before rebuilding.
