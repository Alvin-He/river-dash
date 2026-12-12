# Backend database

The backend opens `database/data.db` relative to its working directory and
creates missing tables at startup. The repository does not require a pre-seeded
database. `./run` starts the backend with `backend/` as its working directory,
so its default file is `backend/database/data.db`.

## Tables

### `configs`

| Column | Type | Meaning |
| --- | --- | --- |
| `name` | `TEXT PRIMARY KEY` | Exact, case-sensitive configuration name. |
| `components` | `TEXT NOT NULL` | Serialized configuration payload; the backend stores it as text. |

The configuration API supports listing, reading by exact name, upserting, and
deleting configurations. Dashboard named layouts are currently stored in
browser-local storage; this table is available through backend configuration
routes and is not the active layout persistence mechanism in the webconsole.

### `users`

| Column | Type | Meaning |
| --- | --- | --- |
| `id` | `INTEGER PRIMARY KEY` | Internal user identifier. |
| `username` | `TEXT NOT NULL UNIQUE` | Login name. |
| `password_hash` | `TEXT NOT NULL` | Argon2 password hash (includes encoded salt and parameters). |

### `sessions`

| Column | Type | Meaning |
| --- | --- | --- |
| `token_hash` | `TEXT PRIMARY KEY NOT NULL` | SHA-256 digest of the bearer/session token. |
| `user_id` | `INTEGER NOT NULL` | References `users.id`. |
| `expires_at` | `INTEGER NOT NULL` | Unix time in seconds when the session expires. |

Session records are purged hourly by the running backend. Browser sessions use
a cookie; non-browser clients may authenticate with a bearer token. Localhost
requests currently bypass backend authentication, so network exposure must be
restricted at the host/firewall and frontend gateway layers. See
[`AUTH_DEVELOPMENT.md`](../../frontend/packages/webconsole/AUTH_DEVELOPMENT.md).
