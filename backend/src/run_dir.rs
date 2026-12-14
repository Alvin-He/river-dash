use std::{
	path::PathBuf,
	sync::LazyLock,
	time::{SystemTime, UNIX_EPOCH},
};

/// Folder for this run's logs: log/log_<unix seconds>.
/// This only computes the path. `main` creates the directory.
pub static RUN_DIR: LazyLock<PathBuf> = LazyLock::new(|| {
	let secs = SystemTime::now()
		.duration_since(UNIX_EPOCH)
		.expect("Time to be greater than UNIX_EPOCH.")
		.as_secs();
	PathBuf::from(format!("log/log_{secs}"))
});
