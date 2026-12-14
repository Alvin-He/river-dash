use std::time::{Duration, SystemTime, UNIX_EPOCH};

use super::super::Database;

/// Returns current Unix time in whole seconds, or an error if the clock predates the epoch.
pub(super) fn now_secs() -> Result<i64, std::time::SystemTimeError> {
	unix_secs(SystemTime::now())
}

/// Converts a system time to whole Unix seconds, reporting times before the epoch.
pub(super) fn unix_secs(
	time: SystemTime,
) -> Result<i64, std::time::SystemTimeError> {
	time.duration_since(UNIX_EPOCH)
		.map(|duration| duration.as_secs() as i64)
}

/// Converts the current time for SQL session operations and logs clock failures.
fn now_secs_sql() -> Result<i64, sqlx::Error> {
	now_secs().map_err(|error| {
		nile_common::error!(
			crate::LOG_TAG,
			"System clock is before Unix epoch during session operation: {error}"
		);
		sqlx::Error::Protocol(error.to_string())
	})
}

impl Database {
	/// Inserts a user row with the supplied password hash.
	pub(super) async fn insert_user(
		&self,
		username: &str,
		password_hash: &str,
	) -> Result<(), sqlx::Error> {
		sqlx::query(
			"INSERT INTO users (username, password_hash) VALUES (?, ?)",
		)
		.bind(username)
		.bind(password_hash)
		.execute(&self.sql_pool)
		.await?;
		Ok(())
	}

	/// Returns (user id, stored password hash) if the user exists.
	pub(super) async fn find_user_credentials(
		&self,
		username: &str,
	) -> Result<Option<(i64, String)>, sqlx::Error> {
		sqlx::query_as("SELECT id, password_hash FROM users WHERE username = ?")
			.bind(username)
			.fetch_optional(&self.sql_pool)
			.await
	}

	/// Persists a hashed session token and its expiration time.
	pub(super) async fn insert_session(
		&self,
		token_hash: &str,
		user_id: i64,
		expires_at: i64,
	) -> Result<(), sqlx::Error> {
		sqlx::query(
			"INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)",
		)
		.bind(token_hash)
		.bind(user_id)
		.bind(expires_at)
		.execute(&self.sql_pool)
		.await?;
		Ok(())
	}

	/// Checks whether a stored session is unexpired at the current Unix time.
	pub(super) async fn session_is_valid(
		&self,
		token_hash: &str,
	) -> Result<bool, sqlx::Error> {
		let row = sqlx::query_scalar::<_, i64>(
			"SELECT 1 FROM sessions WHERE token_hash = ? AND expires_at > ?",
		)
		.bind(token_hash)
		.bind(now_secs_sql()?)
		.fetch_optional(&self.sql_pool)
		.await?;
		Ok(row.is_some())
	}

	/// Removes the session matching the supplied token hash.
	pub(super) async fn delete_session(
		&self,
		token_hash: &str,
	) -> Result<(), sqlx::Error> {
		sqlx::query("DELETE FROM sessions WHERE token_hash = ?")
			.bind(token_hash)
			.execute(&self.sql_pool)
			.await?;
		Ok(())
	}

	/// Deletes sessions whose Unix expiration timestamp has passed.
	pub(super) async fn purge_expired_sessions(
		&self,
	) -> Result<(), sqlx::Error> {
		sqlx::query("DELETE FROM sessions WHERE expires_at <= ?")
			.bind(now_secs_sql()?)
			.execute(&self.sql_pool)
			.await?;
		Ok(())
	}

	/// Spawns a background task that deletes expired sessions hourly.
	pub fn spawn_session_cleanup(&self) {
		let db = self.clone();
		tokio::spawn(async move {
			let mut tick = tokio::time::interval(Duration::from_secs(60 * 60));
			loop {
				tick.tick().await;
				let _ = db.purge_expired_sessions().await;
			}
		});
	}
}
