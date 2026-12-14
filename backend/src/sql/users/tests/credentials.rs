use super::super::credentials::*;
use argon2::password_hash::PasswordHash;

#[test]
fn hash_password_verifies_with_correct_password() {
	let h = hash_password("hunter2").unwrap();
	assert!(verify_password("hunter2", &h));
}

#[test]
fn verify_password_rejects_wrong_password() {
	let h = hash_password("hunter2").unwrap();
	assert!(!verify_password("hunter3", &h));
	assert!(!verify_password("", &h));
}

#[test]
fn hash_password_is_salted_and_not_plaintext() {
	let a = hash_password("same").unwrap();
	let b = hash_password("same").unwrap();
	assert_ne!(a, b, "same password must produce different hashes");
	assert!(!a.contains("same"));
	assert!(a.starts_with("$argon2"));
}

#[test]
fn verify_password_returns_false_for_malformed_stored_hash() {
	assert!(!verify_password("pw", "not a phc string"));
	assert!(!verify_password("pw", ""));
}

#[test]
fn dummy_hash_is_valid_and_cached() {
	let first = dummy_hash().unwrap();
	let second = dummy_hash().unwrap();
	assert!(PasswordHash::new(first).is_ok());
	assert_eq!(first.as_ptr(), second.as_ptr());
	assert!(!verify_password("anything-else", first));
}

#[test]
fn hash_token_is_deterministic_and_url_safe() {
	let a = hash_token("my-token");
	assert_eq!(a, hash_token("my-token"));
	assert_ne!(a, hash_token("my-token2"));
	assert_eq!(a.len(), 43); // SHA-256 = 32 bytes -> 43 base64 chars, no padding
	assert!(!a.contains(['+', '/', '=']));
	assert!(!a.contains("my-token"));
}

#[test]
fn generate_token_is_long_unique_and_url_safe() {
	let a = generate_token();
	let b = generate_token();
	assert_ne!(a, b);
	assert_eq!(a.len(), 43); // 32 random bytes
	assert!(
		a.chars()
			.all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
	);
}
