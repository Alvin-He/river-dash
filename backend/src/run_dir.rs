use std::{
	path::PathBuf,
	sync::LazyLock,
	time::{SystemTime, UNIX_EPOCH},
};

/// Folder for this run's logs: log/log_<unix seconds>.
/// This only computes the path. `main` creates the directory.
/// If the system clock predates the epoch, use the documented epoch-zero directory.
pub static RUN_DIR: LazyLock<PathBuf> = LazyLock::new(|| {
	let secs = SystemTime::now()
		.duration_since(UNIX_EPOCH)
		.map(|duration| duration.as_secs())
		.unwrap_or(0);
	PathBuf::from(format!("log/log_{secs}"))
});
