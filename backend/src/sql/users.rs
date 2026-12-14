/// Authentication and user/session persistence, split by responsibility.
use serde::Deserialize;

mod credentials;
mod database;
mod routes;

#[derive(Deserialize)]
pub struct Credentials {
	username: String,
	password: String,
}

#[cfg(test)]
#[path = "users/tests/mod.rs"]
mod tests;
