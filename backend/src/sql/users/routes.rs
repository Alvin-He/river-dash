use std::net::SocketAddr;

use super::super::Database;
use super::Credentials;
use super::credentials::{
	dummy_hash, generate_token, hash_password, hash_token, verify_password,
};
use axum::{
	Json,
	extract::{ConnectInfo, Request, State},
	http::{HeaderMap, StatusCode, header},
	middleware::Next,
	response::Response,
};
use axum_extra::extract::cookie::{Cookie, CookieJar, SameSite};

pub(super) const SESSION_COOKIE: &str = "session";
pub(super) const SESSION_LIFETIME_SECS: i64 = 7 * 24 * 60 * 60;
/// Accepts `Authorization: Bearer <token>` (non-browser clients) or the session cookie.
pub(super) fn extract_token(
	headers: &HeaderMap,
	jar: &CookieJar,
) -> Option<String> {
	if let Some(t) = headers
		.get(header::AUTHORIZATION)
		.and_then(|v| v.to_str().ok())
		.and_then(|v| v.strip_prefix("Bearer "))
	{
		return Some(t.to_string());
	}
	jar.get(SESSION_COOKIE).map(|c| c.value().to_string())
}

/// Returns whether an address is an IPv4 or IPv6 loopback address.
pub(super) fn is_local(addr: &SocketAddr) -> bool {
	// to_canonical handles IPv4-mapped IPv6 addresses like ::ffff:127.0.0.1
	addr.ip().to_canonical().is_loopback()
}

/// Maps an internal backend failure to the HTTP 500 status.
pub(super) fn internal<E>(_: E) -> StatusCode {
	StatusCode::INTERNAL_SERVER_ERROR
}

/// -----------------------------------
/// 3. Middleware and handler functions
/// -----------------------------------

impl Database {
	/// Middleware: localhost passes through, everyone else needs a valid session.
	pub async fn require_auth(
		State(db): State<Database>,
		ConnectInfo(addr): ConnectInfo<SocketAddr>,
		jar: CookieJar,
		req: Request,
		next: Next,
	) -> Result<Response, StatusCode> {
		if is_local(&addr) {
			return Ok(next.run(req).await);
		}

		let token = extract_token(req.headers(), &jar)
			.ok_or(StatusCode::UNAUTHORIZED)?;

		if db
			.session_is_valid(&hash_token(&token))
			.await
			.map_err(internal)?
		{
			Ok(next.run(req).await)
		} else {
			Err(StatusCode::UNAUTHORIZED)
		}
	}

	/// Verifies credentials, creates a hashed session, and sets the session cookie.
	pub async fn login(
		State(db): State<Database>,
		jar: CookieJar,
		Json(creds): Json<Credentials>,
	) -> Result<(CookieJar, StatusCode), StatusCode> {
		let found = db
			.find_user_credentials(&creds.username)
			.await
			.map_err(internal)?;

		let (user_id, stored_hash) = match found {
			Some((id, hash)) => (Some(id), Some(hash)),
			None => (None, None),
		};

		// If the user doesn't exist we still verify against a dummy hash.
		let password = creds.password;
		let ok = tokio::task::spawn_blocking(move || {
			let hash = match stored_hash.as_deref() {
				Some(hash) => hash,
				None => dummy_hash()?,
			};
			Ok::<_, &'static str>(verify_password(&password, hash))
		})
		.await
		.map_err(internal)?
		.map_err(|error| {
			nile_common::error!(
				crate::LOG_TAG,
				"Unable to prepare dummy password hash: {error}"
			);
			StatusCode::INTERNAL_SERVER_ERROR
		})?;

		let user_id = match (ok, user_id) {
			(true, Some(id)) => id,
			_ => return Err(StatusCode::UNAUTHORIZED),
		};

		let token = generate_token();
		db.insert_session(
			&hash_token(&token),
			user_id,
			super::database::now_secs().map_err(|error| {
				nile_common::error!(
					crate::LOG_TAG,
					"System clock is before Unix epoch while creating session: {error}"
				);
				internal(error)
			})? + SESSION_LIFETIME_SECS,
		)
		.await
		.map_err(internal)?;

		let cookie = Cookie::build((SESSION_COOKIE, token))
			.http_only(false) // Currently this & https unsupported
			.same_site(SameSite::Lax) // Currently FE & BE can be on different sites. If that changes, tighten to Strict or Lax
			.path("/")
			.max_age(time::Duration::seconds(SESSION_LIFETIME_SECS))
			.secure(false)
			.build();

		Ok((jar.add(cookie), StatusCode::NO_CONTENT))
	}

	/// Revokes the presented session and returns a cookie jar with it cleared.
	pub async fn logout(
		State(db): State<Database>,
		jar: CookieJar,
		headers: HeaderMap,
	) -> Result<(CookieJar, StatusCode), StatusCode> {
		if let Some(token) = extract_token(&headers, &jar) {
			db.delete_session(&hash_token(&token))
				.await
				.map_err(internal)?;
		}
		let removal = Cookie::build((SESSION_COOKIE, "")).path("/").build();
		Ok((jar.remove(removal), StatusCode::NO_CONTENT))
	}

	/// Creates a user. Localhost only, which solves the "first user" problem.
	pub async fn setup(
		State(db): State<Database>,
		ConnectInfo(addr): ConnectInfo<SocketAddr>,
		Json(creds): Json<Credentials>,
	) -> Result<StatusCode, StatusCode> {
		if !is_local(&addr) {
			return Err(StatusCode::FORBIDDEN);
		}

		let password = creds.password;
		let hash =
			tokio::task::spawn_blocking(move || hash_password(&password))
				.await
				.map_err(internal)?
				.map_err(internal)?;

		db.insert_user(&creds.username, &hash).await.map_err(|e| {
			if e.as_database_error()
				.map(|d| d.is_unique_violation())
				.unwrap_or(false)
			{
				StatusCode::CONFLICT
			} else {
				StatusCode::INTERNAL_SERVER_ERROR
			}
		})?;

		Ok(StatusCode::CREATED)
	}
}
