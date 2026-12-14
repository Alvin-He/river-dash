use std::time::{Duration, UNIX_EPOCH};

use super::super::database::*;
use super::support::{broken_db, count_sessions, setup_db};

#[test]
fn now_secs_is_a_plausible_unix_timestamp() {
	assert!(now_secs().unwrap() > 1_700_000_000);
}

#[test]
fn unix_secs_rejects_times_before_epoch() {
	let before_epoch = UNIX_EPOCH - Duration::from_secs(1);
	assert!(unix_secs(before_epoch).is_err());
}

#[tokio::test]
async fn insert_and_find_user_roundtrip() {
	let db = setup_db().await;
	db.insert_user("alice", "hash-value").await.unwrap();

	let (id, hash) = db.find_user_credentials("alice").await.unwrap().unwrap();
	assert!(id > 0);
	assert_eq!(hash, "hash-value");
}

#[tokio::test]
async fn find_user_credentials_none_for_unknown_user() {
	let db = setup_db().await;
	assert!(db.find_user_credentials("ghost").await.unwrap().is_none());
}

#[tokio::test]
async fn find_user_credentials_is_case_sensitive() {
	let db = setup_db().await;
	db.insert_user("Alice", "h").await.unwrap();
	assert!(db.find_user_credentials("alice").await.unwrap().is_none());
}

#[tokio::test]
async fn insert_user_duplicate_is_unique_violation() {
	let db = setup_db().await;
	db.insert_user("bob", "h1").await.unwrap();
	let err = db.insert_user("bob", "h2").await.unwrap_err();
	assert!(err.as_database_error().unwrap().is_unique_violation());
}

#[tokio::test]
async fn find_user_treats_sql_metacharacters_as_data() {
	let db = setup_db().await;
	db.insert_user("real", "h").await.unwrap();
	assert!(
		db.find_user_credentials("' OR '1'='1")
			.await
			.unwrap()
			.is_none()
	);
}

#[tokio::test]
async fn session_is_valid_for_unexpired_session() {
	let db = setup_db().await;
	db.insert_session("th", 1, now_secs().unwrap() + 60)
		.await
		.unwrap();
	assert!(db.session_is_valid("th").await.unwrap());
}

#[tokio::test]
async fn session_is_invalid_when_expired() {
	let db = setup_db().await;
	db.insert_session("th", 1, now_secs().unwrap() - 1)
		.await
		.unwrap();
	assert!(!db.session_is_valid("th").await.unwrap());
}

#[tokio::test]
async fn session_is_invalid_when_unknown() {
	let db = setup_db().await;
	assert!(!db.session_is_valid("nope").await.unwrap());
}

#[tokio::test]
async fn insert_session_duplicate_token_hash_errors() {
	let db = setup_db().await;
	db.insert_session("dup", 1, now_secs().unwrap() + 60)
		.await
		.unwrap();
	assert!(
		db.insert_session("dup", 2, now_secs().unwrap() + 60)
			.await
			.is_err()
	);
}

#[tokio::test]
async fn delete_session_removes_only_that_session() {
	let db = setup_db().await;
	db.insert_session("a", 1, now_secs().unwrap() + 60)
		.await
		.unwrap();
	db.insert_session("b", 1, now_secs().unwrap() + 60)
		.await
		.unwrap();

	db.delete_session("a").await.unwrap();

	assert!(!db.session_is_valid("a").await.unwrap());
	assert!(db.session_is_valid("b").await.unwrap());
}

#[tokio::test]
async fn delete_session_missing_is_ok() {
	let db = setup_db().await;
	assert!(db.delete_session("never-existed").await.is_ok());
}

#[tokio::test]
async fn purge_expired_sessions_removes_only_expired() {
	let db = setup_db().await;
	db.insert_session("old1", 1, now_secs().unwrap() - 100)
		.await
		.unwrap();
	db.insert_session("old2", 1, now_secs().unwrap() - 1)
		.await
		.unwrap();
	db.insert_session("fresh", 1, now_secs().unwrap() + 100)
		.await
		.unwrap();

	db.purge_expired_sessions().await.unwrap();

	assert_eq!(count_sessions(&db).await, 1);
	assert!(db.session_is_valid("fresh").await.unwrap());
}

#[tokio::test]
async fn spawn_session_cleanup_purges_on_first_tick() {
	let db = setup_db().await;
	db.insert_session("old", 1, now_secs().unwrap() - 100)
		.await
		.unwrap();
	db.insert_session("fresh", 1, now_secs().unwrap() + 100)
		.await
		.unwrap();

	db.spawn_session_cleanup(); // interval's first tick fires immediately

	// poll rather than sleep a fixed time
	for _ in 0..40 {
		if count_sessions(&db).await == 1 {
			break;
		}
		tokio::time::sleep(Duration::from_millis(50)).await;
	}
	assert_eq!(count_sessions(&db).await, 1);
	assert!(db.session_is_valid("fresh").await.unwrap());
}

#[tokio::test]
async fn db_methods_error_on_closed_pool() {
	let db = broken_db().await;
	assert!(db.insert_user("u", "h").await.is_err());
	assert!(db.find_user_credentials("u").await.is_err());
	assert!(db.insert_session("t", 1, 0).await.is_err());
	assert!(db.session_is_valid("t").await.is_err());
	assert!(db.delete_session("t").await.is_err());
	assert!(db.purge_expired_sessions().await.is_err());
}
