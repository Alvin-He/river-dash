use std::{io, sync::OnceLock, time::SystemTime};

use tokio::sync::broadcast::Sender;

use crate::topics::{ImplTypes, TopicUpdate};

static STATUS_LOG_SENDER: OnceLock<Sender<TopicUpdate>> = OnceLock::new();

/// Attach the shared GDT log topic to the process log target.
pub fn attach(sender: Sender<TopicUpdate>) {
	let _ = STATUS_LOG_SENDER.set(sender);
}

/// Forward backend errors and critical messages through the status bar's GDT topic.
pub struct StatusLogTarget;

impl nile_common::log::Target for StatusLogTarget {
	/// Writes a structured application log message to the status topic.
	fn log(&self, message: &nile_common::log::Message) -> io::Result<()> {
		let severity = match message.severity {
			nile_common::log::Severity::Debug => "[DBG]",
			nile_common::log::Severity::Info => "[INF]",
			nile_common::log::Severity::Warning => "[WRN]",
			nile_common::log::Severity::Error => "[ERR]",
			nile_common::log::Severity::Critical => "[CRT]",
		};

		if let Some(sender) = STATUS_LOG_SENDER.get() {
			let line = format!(
				"{:>16}µs [{}] <{}> {}\n",
				message.timestamp.micros(),
				severity,
				message.tag,
				message.message,
			);
			_ = sender.send(TopicUpdate::new(
				ImplTypes::Message(line),
				SystemTime::now(),
			));
		}

		Ok(())
	}
}
