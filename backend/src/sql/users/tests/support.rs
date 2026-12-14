use std::net::SocketAddr;

use sqlx::{SqlitePool, sqlite::SqlitePoolOptions};

use super::super::super::Database;
use super::super::{Credentials, credentials::hash_password};

// ---------- setup helpers ----------

pub(super) async fn setup_pool() -> SqlitePool {
	let pool = SqlitePoolOptions::new()
		.max_connections(1) // each `sqlite::memory:` connection is its own DB
		.connect("sqlite::memory:")
		.await
		.expect("failed to open in-memory sqlite");

	sqlx::query(
		"CREATE TABLE users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL
            )",
	)
	.execute(&pool)
	.await
	.unwrap();

	sqlx::query(
		"CREATE TABLE sessions (
                token_hash TEXT PRIMARY KEY NOT NULL,
                user_id INTEGER NOT NULL,
                expires_at INTEGER NOT NULL
            )",
	)
	.execute(&pool)
	.await
	.unwrap();

	pool
}

pub(super) async fn setup_db() -> Database {
	Database::new(setup_pool().await)
}

/// Verify failure if pool is closed
pub(super) async fn broken_db() -> Database {
	let pool = setup_pool().await;
	pool.close().await;
	Database::new(pool)
}

pub(super) fn addr(s: &str) -> SocketAddr {
	s.parse().unwrap()
}

pub(super) fn creds(u: &str, p: &str) -> Credentials {
	Credentials {
		username: u.to_string(),
		password: p.to_string(),
	}
}

/// Inserts a user directly and returns its id.
pub(super) async fn seed_user(
	db: &Database,
	username: &str,
	password: &str,
) -> i64 {
	let hash = hash_password(password).unwrap();
	db.insert_user(username, &hash).await.unwrap();
	db.find_user_credentials(username).await.unwrap().unwrap().0
}

pub(super) async fn count_sessions(db: &Database) -> i64 {
	sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM sessions")
		.fetch_one(&db.sql_pool)
		.await
		.unwrap()
}
