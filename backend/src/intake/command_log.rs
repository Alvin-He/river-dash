use crate::run_dir::RUN_DIR;
use std::{
	fs::{self, File, OpenOptions},
	io::{self, Write},
	sync::Mutex,
	time::{SystemTime, UNIX_EPOCH},
};

const HEADER: &str = "timestamp,type,id,name/status_code,data\n";

#[derive(Clone, Copy)]
pub enum EntryKind {
	Command,
	Reply,
}

impl EntryKind {
	/// Returns the stable CSV label for this entry kind.
	fn as_str(self) -> &'static str {
		match self {
			EntryKind::Command => "command",
			EntryKind::Reply => "reply",
		}
	}
}

pub struct CommandLog {
	file: Mutex<File>,
}

impl CommandLog {
	/// Opens (or creates) `command_logs.csv` in this run's log directory, in append mode.
	/// Writes the header only if the file is new/empty.
	pub fn open() -> io::Result<Self> {
		let path = RUN_DIR.join("command_logs.csv");
		if let Some(dir) = path.parent() {
			fs::create_dir_all(dir)?;
		}

		let mut file =
			OpenOptions::new().create(true).append(true).open(&path)?;

		if file.metadata()?.len() == 0 {
			file.write_all(HEADER.as_bytes())?;
		}

		Ok(Self {
			file: Mutex::new(file),
		})
	}

	/// Appends one CSV row with a Unix timestamp in microseconds.
	pub fn write(
		&self,
		kind: EntryKind,
		id: &str,
		name_or_status: &str,
		data: &str,
	) -> io::Result<()> {
		// Unix time in microseconds. Swap in chrono here if you want RFC 3339.
		let ts = SystemTime::now()
			.duration_since(UNIX_EPOCH)
			.map(|d| d.as_micros())
			.unwrap_or(0);

		// Build the whole line first so it goes out in one write
		let line = format!(
			"{},{},{},{},{}\n",
			ts,
			kind.as_str(),
			csv_escape(id),
			csv_escape(name_or_status),
			csv_escape(data),
		);

		// A poisoned lock just means another thread panicked mid-write;
		// the file is still usable.
		let mut f = self.file.lock().unwrap_or_else(|e| e.into_inner());
		f.write_all(line.as_bytes())
	}
}

/// RFC 4180 escaping: quote fields containing commas, quotes, or newlines.
pub fn csv_escape(s: &str) -> String {
	if s.contains([',', '"', '\n', '\r']) {
		format!("\"{}\"", s.replace('"', "\"\""))
	} else {
		s.to_owned()
	}
}
