use std::{
	fs::{self, File, OpenOptions},
	io::{self, Write},
	time::UNIX_EPOCH,
};

use nile_common::{error, warning};
use tokio::sync::broadcast::{Receiver, error::RecvError};

use super::{DefTypes, ImplTypes, TopicUpdate};
use crate::{LOG_TAG, intake::command_log::csv_escape, run_dir::RUN_DIR};

/// Start logging a topic to <run dir>/<topic>.csv.
pub fn spawn(name: String, def: &DefTypes, mut rx: Receiver<TopicUpdate>) {
	let cols = columns(def);

	let mut file = match open(&name, &cols) {
		Ok(f) => f,
		Err(e) => {
			error!(LOG_TAG, "Unable to open CSV log for `{name}`: {e}");
			return;
		}
	};

	tokio::spawn(async move {
		let mut row: Vec<String> = Vec::with_capacity(cols.len());
		let mut warned = false;

		loop {
			match rx.recv().await {
				Ok(update) => {
					row.clear();
					collect_values(update.get_data(), &mut row);

					if row.len() != cols.len() {
						if !warned {
							warning!(
								LOG_TAG,
								"CSV log `{name}`: update has {} values, expected {}. Skipping mismatched rows.",
								row.len(),
								cols.len()
							);
							warned = true;
						}
						continue;
					}

					let ts = update
						.get_timestamp()
						.duration_since(UNIX_EPOCH)
						.map(|d| d.as_micros())
						.unwrap_or(0);

					let line = format!("{ts},{}\n", row.join(","));
					if let Err(e) = file.write_all(line.as_bytes()) {
						error!(LOG_TAG, "CSV log `{name}` write failed: {e}");
					}
				}
				Err(RecvError::Closed) => break,
				Err(RecvError::Lagged(n)) => {
					warning!(
						LOG_TAG,
						"CSV log `{name}` lagged, dropped {n} rows"
					);
				}
			}
		}
	});
}

/// Opens or creates the topic CSV file and writes its header when empty.
fn open(name: &str, cols: &[String]) -> io::Result<File> {
	let safe: String = name
		.chars()
		.map(|c| {
			if c.is_ascii_alphanumeric() || matches!(c, '_' | '-' | '.') {
				c
			} else {
				'_'
			}
		})
		.collect();

	fs::create_dir_all(&*RUN_DIR)?;
	let mut file = OpenOptions::new()
		.create(true)
		.append(true)
		.open(RUN_DIR.join(format!("{safe}.csv")))?;

	if file.metadata()?.len() == 0 {
		let header = std::iter::once("timestamp".to_owned())
			.chain(cols.iter().map(|c| csv_escape(c)))
			.collect::<Vec<_>>()
			.join(",");
		writeln!(file, "{header}")?;
	}
	Ok(file)
}

/// Column names. A bare value gets the column "value"; groups become
/// "name" / "group/name". An ADT is a single column, whatever it contains.
fn columns(def: &DefTypes) -> Vec<String> {
	let mut cols = Vec::new();
	match def {
		DefTypes::Group(items) | DefTypes::Record(items) => {
			for (name, t) in items {
				collect_columns(name, t, &mut cols);
			}
		}
		other => collect_columns("value", other, &mut cols),
	}
	cols
}

/// Appends leaf column names for a nested declaration using slash paths.
fn collect_columns(path: &str, def: &DefTypes, out: &mut Vec<String>) {
	match def {
		DefTypes::Group(items) | DefTypes::Record(items) => {
			for (name, t) in items {
				collect_columns(&format!("{path}/{name}"), t, out);
			}
		}
		_ => out.push(path.to_owned()),
	}
}

/// Flatten a value in the same order `columns` flattens the definition.
fn collect_values(v: &ImplTypes, out: &mut Vec<String>) {
	match v {
		ImplTypes::Group(items) | ImplTypes::Record(items) => {
			for item in items {
				collect_values(item, out);
			}
		}
		ImplTypes::Message(s) => out.push(csv_escape(s)),
		ImplTypes::Enumeration(i) => {
			out.push(i.map(|i| i.to_string()).unwrap_or_default())
		}
		ImplTypes::ADT(..) => out.push(csv_escape(&render(v))),
		scalar => out.push(render(scalar)),
	}
}

/// Compact JSON-style text for any value, used for ADT cells.
/// ADT:   {"v":<discriminant or null>,"d":<inner value>}
/// Group/Record: [a,b,c]   Enum: discriminant or null   Message: JSON string
fn render(v: &ImplTypes) -> String {
	match v {
		ImplTypes::F32(x) => x.to_string(),
		ImplTypes::F64(x) => x.to_string(),
		ImplTypes::I16(x) => x.to_string(),
		ImplTypes::I32(x) => x.to_string(),
		ImplTypes::I64(x) => x.to_string(),
		ImplTypes::U16(x) => x.to_string(),
		ImplTypes::U32(x) => x.to_string(),
		ImplTypes::U64(x) => x.to_string(),
		ImplTypes::Message(s) => {
			serde_json::to_string(s).unwrap_or_else(|_| "\"\"".into())
		}
		ImplTypes::Enumeration(i) => {
			i.map(|i| i.to_string()).unwrap_or_else(|| "null".into())
		}
		ImplTypes::Group(items) | ImplTypes::Record(items) => {
			let inner: Vec<String> = items.iter().map(render).collect();
			format!("[{}]", inner.join(","))
		}
		ImplTypes::ADT(Some(i), inner) => {
			format!("{{\"v\":{i},\"d\":{}}}", render(inner))
		}
		ImplTypes::ADT(None, _) => "{\"v\":null}".into(),
	}
}
