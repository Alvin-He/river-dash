use std::sync::OnceLock;

use argon2::{
	Argon2,
	password_hash::{
		PasswordHash, PasswordHasher, PasswordVerifier, SaltString,
		rand_core::{OsRng, RngCore},
	},
};
use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use sha2::{Digest, Sha256};

/// Hashes a password with a fresh random salt for database storage.
pub(super) fn hash_password(
	pw: &str,
) -> Result<String, argon2::password_hash::Error> {
	let salt = SaltString::generate(&mut OsRng);
	Ok(Argon2::default()
		.hash_password(pw.as_bytes(), &salt)?
		.to_string())
}

/// Checks a password against its encoded Argon2 hash.
pub(super) fn verify_password(pw: &str, stored: &str) -> bool {
	PasswordHash::new(stored)
		.map(|h| Argon2::default().verify_password(pw.as_bytes(), &h).is_ok())
		.unwrap_or(false)
}

/// Verified against when a username doesn't exist
pub(super) fn dummy_hash() -> Result<&'static str, &'static str> {
	static HASH: OnceLock<Result<String, String>> = OnceLock::new();
	HASH.get_or_init(|| {
		hash_password("dummy-password-for-timing")
			.map_err(|error| error.to_string())
	})
	.as_ref()
	.map(String::as_str)
	.map_err(|_| "Unable to create dummy password hash")
}

/// Storing the hash to avoid exploitable data leaks (3201!)
pub(super) fn hash_token(token: &str) -> String {
	URL_SAFE_NO_PAD.encode(Sha256::digest(token.as_bytes()))
}

/// Creating a session token for a user
pub(super) fn generate_token() -> String {
	let mut bytes = [0u8; 32];
	OsRng.fill_bytes(&mut bytes);
	URL_SAFE_NO_PAD.encode(bytes)
}
