use super::super::super::Database;
use super::super::credentials::{generate_token, hash_token, verify_password};
use super::super::database::now_secs;
use super::super::routes::*;
use super::support::{
	addr, broken_db, count_sessions, creds, seed_user, setup_db,
};
use axum::{
	Json, Router,
	extract::{ConnectInfo, Request, State},
	http::{HeaderMap, HeaderValue, StatusCode, header},
	middleware,
	routing::get,
};
use axum_extra::extract::cookie::{Cookie, CookieJar};
use time;
use tower::ServiceExt;

const LOCAL: &str = "127.0.0.1:4000";
const REMOTE: &str = "203.0.113.7:4000";

#[test]
fn extract_token_reads_bearer_header() {
	let mut h = HeaderMap::new();
	h.insert(
		header::AUTHORIZATION,
		HeaderValue::from_static("Bearer abc123"),
	);
	assert_eq!(extract_token(&h, &CookieJar::new()), Some("abc123".into()));
}

#[test]
fn extract_token_reads_session_cookie() {
	let jar = CookieJar::new().add(Cookie::new(SESSION_COOKIE, "cookie-tok"));
	assert_eq!(
		extract_token(&HeaderMap::new(), &jar),
		Some("cookie-tok".into())
	);
}

#[test]
fn extract_token_prefers_header_over_cookie() {
	let mut h = HeaderMap::new();
	h.insert(
		header::AUTHORIZATION,
		HeaderValue::from_static("Bearer from-header"),
	);
	let jar = CookieJar::new().add(Cookie::new(SESSION_COOKIE, "from-cookie"));
	assert_eq!(extract_token(&h, &jar), Some("from-header".into()));
}

#[test]
fn extract_token_ignores_non_bearer_schemes() {
	let mut h = HeaderMap::new();
	h.insert(
		header::AUTHORIZATION,
		HeaderValue::from_static("Basic dXNlcjpwdw=="),
	);
	assert_eq!(extract_token(&h, &CookieJar::new()), None);

	// falls back to the cookie if there is one
	let jar = CookieJar::new().add(Cookie::new(SESSION_COOKIE, "fallback"));
	assert_eq!(extract_token(&h, &jar), Some("fallback".into()));
}

#[test]
fn extract_token_is_case_sensitive_on_bearer_prefix() {
	let mut h = HeaderMap::new();
	h.insert(
		header::AUTHORIZATION,
		HeaderValue::from_static("bearer abc"),
	);
	assert_eq!(extract_token(&h, &CookieJar::new()), None);
}

#[test]
fn extract_token_none_when_nothing_present() {
	assert_eq!(extract_token(&HeaderMap::new(), &CookieJar::new()), None);
}

#[test]
fn is_local_accepts_loopback_addresses() {
	assert!(is_local(&addr("127.0.0.1:80")));
	assert!(is_local(&addr("127.1.2.3:80")));
	assert!(is_local(&addr("[::1]:80")));
	assert!(is_local(&addr("[::ffff:127.0.0.1]:80"))); // IPv4-mapped
}

#[test]
fn is_local_rejects_non_loopback_addresses() {
	assert!(!is_local(&addr("192.168.1.10:80")));
	assert!(!is_local(&addr("8.8.8.8:80")));
	assert!(!is_local(&addr("0.0.0.0:80")));
	assert!(!is_local(&addr("[2001:db8::1]:80")));
	assert!(!is_local(&addr("[::ffff:192.168.1.10]:80")));
}

#[test]
fn internal_maps_any_error_to_500() {
	assert_eq!(internal("anything"), StatusCode::INTERNAL_SERVER_ERROR);
}

#[tokio::test]
async fn setup_from_localhost_creates_user_with_hashed_password() {
	let db = setup_db().await;
	let status = Database::setup(
		State(db.clone()),
		ConnectInfo(addr(LOCAL)),
		Json(creds("admin", "s3cret")),
	)
	.await
	.unwrap();
	assert_eq!(status, StatusCode::CREATED);

	let (_, stored) = db.find_user_credentials("admin").await.unwrap().unwrap();
	assert_ne!(stored.as_str(), "s3cret");
	assert!(verify_password("s3cret", &stored));
}

#[tokio::test]
async fn setup_from_remote_is_forbidden_and_creates_nothing() {
	let db = setup_db().await;
	let result = Database::setup(
		State(db.clone()),
		ConnectInfo(addr(REMOTE)),
		Json(creds("admin", "pw")),
	)
	.await;

	assert_eq!(result.err(), Some(StatusCode::FORBIDDEN));
	assert!(db.find_user_credentials("admin").await.unwrap().is_none());
}

#[tokio::test]
async fn setup_duplicate_username_is_conflict() {
	let db = setup_db().await;
	seed_user(&db, "admin", "pw").await;

	let result = Database::setup(
		State(db),
		ConnectInfo(addr(LOCAL)),
		Json(creds("admin", "other")),
	)
	.await;
	assert_eq!(result.err(), Some(StatusCode::CONFLICT));
}

#[tokio::test]
async fn setup_returns_500_on_db_error() {
	let db = broken_db().await;
	let result = Database::setup(
		State(db),
		ConnectInfo(addr(LOCAL)),
		Json(creds("admin", "pw")),
	)
	.await;
	assert_eq!(result.err(), Some(StatusCode::INTERNAL_SERVER_ERROR));
}

// ---------- 3b. login handler ----------

#[tokio::test]
async fn login_success_sets_cookie_and_stores_hashed_session() {
	let db = setup_db().await;
	let user_id = seed_user(&db, "alice", "correct-horse").await;

	let (jar, status) = Database::login(
		State(db.clone()),
		CookieJar::new(),
		Json(creds("alice", "correct-horse")),
	)
	.await
	.unwrap();

	assert_eq!(status, StatusCode::NO_CONTENT);

	let cookie = jar
		.get(SESSION_COOKIE)
		.expect("session cookie should be set");
	let token = cookie.value();
	assert_eq!(token.len(), 43);
	assert_eq!(cookie.path(), Some("/"));
	assert_eq!(
		cookie.max_age(),
		Some(time::Duration::seconds(SESSION_LIFETIME_SECS))
	);

	// Only the hash of the token is stored, never the token itself
	let row: (String, i64, i64) =
		sqlx::query_as("SELECT token_hash, user_id, expires_at FROM sessions")
			.fetch_one(&db.sql_pool)
			.await
			.unwrap();
	assert_eq!(row.0, hash_token(token));
	assert_ne!(row.0, token);
	assert_eq!(row.1, user_id);

	let expected = now_secs().unwrap() + SESSION_LIFETIME_SECS;
	assert!(
		(row.2 - expected).abs() <= 10,
		"expiry should be ~7 days out"
	);

	assert!(db.session_is_valid(&hash_token(token)).await.unwrap());
}

#[tokio::test]
async fn login_wrong_password_is_unauthorized_and_creates_no_session() {
	let db = setup_db().await;
	seed_user(&db, "alice", "right").await;

	let result = Database::login(
		State(db.clone()),
		CookieJar::new(),
		Json(creds("alice", "wrong")),
	)
	.await;

	assert_eq!(result.err(), Some(StatusCode::UNAUTHORIZED));
	assert_eq!(count_sessions(&db).await, 0);
}

#[tokio::test]
async fn login_unknown_user_is_unauthorized_and_creates_no_session() {
	let db = setup_db().await;

	let result = Database::login(
		State(db.clone()),
		CookieJar::new(),
		Json(creds("ghost", "whatever")),
	)
	.await;

	assert_eq!(result.err(), Some(StatusCode::UNAUTHORIZED));
	assert_eq!(count_sessions(&db).await, 0);
}

#[tokio::test]
async fn login_twice_creates_two_distinct_sessions() {
	let db = setup_db().await;
	seed_user(&db, "alice", "pw").await;

	let (j1, _) = Database::login(
		State(db.clone()),
		CookieJar::new(),
		Json(creds("alice", "pw")),
	)
	.await
	.unwrap();
	let (j2, _) = Database::login(
		State(db.clone()),
		CookieJar::new(),
		Json(creds("alice", "pw")),
	)
	.await
	.unwrap();

	assert_ne!(
		j1.get(SESSION_COOKIE).unwrap().value(),
		j2.get(SESSION_COOKIE).unwrap().value()
	);
	assert_eq!(count_sessions(&db).await, 2);
}

#[tokio::test]
async fn login_returns_500_on_db_error() {
	let db = broken_db().await;
	let result =
		Database::login(State(db), CookieJar::new(), Json(creds("a", "b")))
			.await;
	assert_eq!(result.err(), Some(StatusCode::INTERNAL_SERVER_ERROR));
}

// ---------- 3c. logout handler ----------

#[tokio::test]
async fn logout_with_cookie_deletes_session_and_clears_cookie() {
	let db = setup_db().await;
	let token = generate_token();
	db.insert_session(&hash_token(&token), 1, now_secs().unwrap() + 60)
		.await
		.unwrap();

	let jar = CookieJar::new().add(Cookie::new(SESSION_COOKIE, token.clone()));
	let (jar, status) =
		Database::logout(State(db.clone()), jar, HeaderMap::new())
			.await
			.unwrap();

	assert_eq!(status, StatusCode::NO_CONTENT);
	assert!(!db.session_is_valid(&hash_token(&token)).await.unwrap());
	assert!(jar.get(SESSION_COOKIE).is_none());
}

#[tokio::test]
async fn logout_with_bearer_header_deletes_session() {
	let db = setup_db().await;
	let token = generate_token();
	db.insert_session(&hash_token(&token), 1, now_secs().unwrap() + 60)
		.await
		.unwrap();

	let mut headers = HeaderMap::new();
	headers.insert(
		header::AUTHORIZATION,
		HeaderValue::from_str(&format!("Bearer {token}")).unwrap(),
	);
	let (_, status) =
		Database::logout(State(db.clone()), CookieJar::new(), headers)
			.await
			.unwrap();

	assert_eq!(status, StatusCode::NO_CONTENT);
	assert!(!db.session_is_valid(&hash_token(&token)).await.unwrap());
}

#[tokio::test]
async fn logout_without_token_still_returns_204() {
	let db = setup_db().await;
	let (_, status) =
		Database::logout(State(db), CookieJar::new(), HeaderMap::new())
			.await
			.unwrap();
	assert_eq!(status, StatusCode::NO_CONTENT);
}

#[tokio::test]
async fn logout_leaves_other_sessions_alone() {
	let db = setup_db().await;
	let mine = generate_token();
	let other = generate_token();
	db.insert_session(&hash_token(&mine), 1, now_secs().unwrap() + 60)
		.await
		.unwrap();
	db.insert_session(&hash_token(&other), 1, now_secs().unwrap() + 60)
		.await
		.unwrap();

	let jar = CookieJar::new().add(Cookie::new(SESSION_COOKIE, mine));
	let _ = Database::logout(State(db.clone()), jar, HeaderMap::new())
		.await
		.unwrap();

	assert!(db.session_is_valid(&hash_token(&other)).await.unwrap());
	assert_eq!(count_sessions(&db).await, 1);
}

#[tokio::test]
async fn logout_returns_500_on_db_error() {
	let db = broken_db().await;
	let jar = CookieJar::new().add(Cookie::new(SESSION_COOKIE, "tok"));
	let result = Database::logout(State(db), jar, HeaderMap::new()).await;
	assert_eq!(result.err(), Some(StatusCode::INTERNAL_SERVER_ERROR));
}

// ---------- 3d. require_auth middleware (via a real Router) ----------

fn protected_app(db: Database) -> Router {
	Router::new()
		.route("/protected", get(|| async { "ok" }))
		.layer(middleware::from_fn_with_state(db, Database::require_auth))
}

/// Sends GET /protected as if from `peer`, optionally with a Bearer header and/or session cookie.
async fn call(
	app: Router,
	peer: &str,
	bearer: Option<&str>,
	cookie: Option<&str>,
) -> StatusCode {
	let mut b = Request::builder().uri("/protected");
	if let Some(t) = bearer {
		b = b.header(header::AUTHORIZATION, format!("Bearer {t}"));
	}
	if let Some(t) = cookie {
		b = b.header(header::COOKIE, format!("{SESSION_COOKIE}={t}"));
	}
	let mut req = b.body(axum::body::Body::empty()).unwrap();
	req.extensions_mut().insert(ConnectInfo(addr(peer)));

	app.oneshot(req).await.unwrap().status()
}

async fn db_with_session(token: &str) -> Database {
	let db = setup_db().await;
	db.insert_session(&hash_token(token), 1, now_secs().unwrap() + 60)
		.await
		.unwrap();
	db
}

#[tokio::test]
async fn require_auth_lets_localhost_through_without_credentials() {
	let db = setup_db().await;
	assert_eq!(
		call(protected_app(db), LOCAL, None, None).await,
		StatusCode::OK
	);
}

#[tokio::test]
async fn require_auth_lets_ipv4_mapped_loopback_through() {
	let db = setup_db().await;
	let status =
		call(protected_app(db), "[::ffff:127.0.0.1]:4000", None, None).await;
	assert_eq!(status, StatusCode::OK);
}

#[tokio::test]
async fn require_auth_rejects_remote_without_token() {
	let db = setup_db().await;
	assert_eq!(
		call(protected_app(db), REMOTE, None, None).await,
		StatusCode::UNAUTHORIZED
	);
}

#[tokio::test]
async fn require_auth_accepts_remote_with_valid_bearer() {
	let db = db_with_session("good-token").await;
	assert_eq!(
		call(protected_app(db), REMOTE, Some("good-token"), None).await,
		StatusCode::OK
	);
}

#[tokio::test]
async fn require_auth_accepts_remote_with_valid_cookie() {
	let db = db_with_session("good-token").await;
	assert_eq!(
		call(protected_app(db), REMOTE, None, Some("good-token")).await,
		StatusCode::OK
	);
}

#[tokio::test]
async fn require_auth_rejects_unknown_token() {
	let db = db_with_session("good-token").await;
	assert_eq!(
		call(protected_app(db), REMOTE, Some("bad-token"), None).await,
		StatusCode::UNAUTHORIZED
	);
}

#[tokio::test]
async fn require_auth_rejects_expired_session() {
	let db = setup_db().await;
	db.insert_session(&hash_token("old"), 1, now_secs().unwrap() - 5)
		.await
		.unwrap();
	assert_eq!(
		call(protected_app(db), REMOTE, Some("old"), None).await,
		StatusCode::UNAUTHORIZED
	);
}

#[tokio::test]
async fn require_auth_rejects_the_stored_hash_used_as_a_token() {
	// Leaking the DB must not let someone authenticate with the stored value
	let db = db_with_session("good-token").await;
	let stolen = hash_token("good-token");
	assert_eq!(
		call(protected_app(db), REMOTE, Some(&stolen), None).await,
		StatusCode::UNAUTHORIZED
	);
}

#[tokio::test]
async fn require_auth_returns_500_on_db_error_for_remote() {
	let db = broken_db().await;
	assert_eq!(
		call(protected_app(db), REMOTE, Some("tok"), None).await,
		StatusCode::INTERNAL_SERVER_ERROR
	);
}

#[tokio::test]
async fn require_auth_localhost_skips_db_entirely() {
	// Even with a dead DB, localhost still gets through
	let db = broken_db().await;
	assert_eq!(
		call(protected_app(db), LOCAL, None, None).await,
		StatusCode::OK
	);
}

#[tokio::test]
async fn full_flow_setup_login_access_logout() {
	let db = setup_db().await;

	Database::setup(
		State(db.clone()),
		ConnectInfo(addr(LOCAL)),
		Json(creds("admin", "pw")),
	)
	.await
	.unwrap();

	let (jar, _) = Database::login(
		State(db.clone()),
		CookieJar::new(),
		Json(creds("admin", "pw")),
	)
	.await
	.unwrap();
	let token = jar.get(SESSION_COOKIE).unwrap().value().to_string();

	// remote client can now reach the protected route
	assert_eq!(
		call(protected_app(db.clone()), REMOTE, Some(&token), None).await,
		StatusCode::OK
	);

	let _ = Database::logout(State(db.clone()), jar, HeaderMap::new())
		.await
		.unwrap();

	// ...and can't after logging out
	assert_eq!(
		call(protected_app(db), REMOTE, Some(&token), None).await,
		StatusCode::UNAUTHORIZED
	);
}
