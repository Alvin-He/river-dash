//! Startup configuration for the existing NILE TCP clients.
use std::{env, net::SocketAddr, time::SystemTime};

use crate::topics::{ImplTypes, TopicRegistry, TopicUpdate};
use super::{
	nile_commands::NILE_COMMAND_CLIENT_ADDR_TOPIC,
	nile_stand::NILE_STREAM_CLIENT_ADDR_TOPIC,
};

const STREAM_ENV: &str = "RIVER_DASH_NILE_STREAM_ADDR";
const COMMAND_ENV: &str = "RIVER_DASH_NILE_COMMAND_ADDR";

#[derive(Debug, Default, PartialEq, Eq)]
pub struct StandConnectionConfig {
	stream: Option<SocketAddr>,
	command: Option<SocketAddr>,
}

fn parse_address(name: &str, value: Option<&str>) -> Result<Option<SocketAddr>, String> {
	let Some(value) = value else { return Ok(None) };
	let address = value.parse::<SocketAddr>()
		.map_err(|_| format!("{name} must be an IP address with a port"))?;
	if address.port() == 0 || address.ip().is_unspecified() || address.ip().is_multicast() {
		return Err(format!("{name} must specify a destination IP and nonzero port"));
	}
	Ok(Some(address))
}

fn read_env(name: &str) -> Result<Option<String>, String> {
	match env::var(name) {
		Ok(value) => Ok(Some(value)),
		Err(env::VarError::NotPresent) => Ok(None),
		Err(env::VarError::NotUnicode(_)) => Err(format!("{name} is not valid text")),
	}
}

impl StandConnectionConfig {
	pub fn from_env() -> Result<Self, String> {
		let stream = read_env(STREAM_ENV)?;
		let command = read_env(COMMAND_ENV)?;
		Self::parse(stream.as_deref(), command.as_deref())
	}

	fn parse(stream: Option<&str>, command: Option<&str>) -> Result<Self, String> {
		Ok(Self {
			stream: parse_address(STREAM_ENV, stream)?,
			command: parse_address(COMMAND_ENV, command)?,
		})
	}

	/// Call after both clients have subscribed to their address topics.
	/// Retain configured destinations for read-only browser bootstrap.
	pub async fn publish(&self, registry: &TopicRegistry) {
		let registry = registry.lock().await;
		for (name, address) in [
			(NILE_STREAM_CLIENT_ADDR_TOPIC, self.stream),
			(NILE_COMMAND_CLIENT_ADDR_TOPIC, self.command),
		] {
			if let Some(address) = address {
				let topic = registry.get_topic(name).expect("Address topic initialized by NILE client");
				topic.publish_retained_state(TopicUpdate::new(
					ImplTypes::Message(address.to_string()),
					SystemTime::now(),
				));
			}
		}
	}
}

#[cfg(test)]
mod tests {
	use super::*;
	use crate::{stream::{replication::ReplicationServer, schema::TopicOpenMode}, topics::{DefTypes, Topic}};

	#[test]
	fn no_implicit_stand_destination() {
		assert_eq!(StandConnectionConfig::parse(None, None).unwrap(), StandConnectionConfig::default());
	}

	#[test]
	fn accepts_independent_explicit_addresses() {
		let config = StandConnectionConfig::parse(Some("127.0.0.1:9001"), Some("[::1]:9002")).unwrap();
		assert_eq!(config.stream.unwrap().to_string(), "127.0.0.1:9001");
		assert_eq!(config.command.unwrap().to_string(), "[::1]:9002");
		assert!(StandConnectionConfig::parse(None, Some("127.0.0.1:9002")).unwrap().stream.is_none());
	}

	#[test]
	fn rejects_invalid_destinations() {
		for address in ["", "127.0.0.1", "localhost:9001", "127.0.0.1:0", "0.0.0.0:9001", "[::]:9001", "224.0.0.1:9001", "127.0.0.1:65536"] {
			assert!(StandConnectionConfig::parse(Some(address), None).is_err(), "{address}");
		}
	}

	#[tokio::test]
	async fn delivers_only_configured_address_to_existing_subscriber() {
		let server = ReplicationServer::new();
		let registry = TopicRegistry::new(&server);
		let (mut stream, mut command) = {
			let mut registry = registry.lock().await;
			for name in [NILE_STREAM_CLIENT_ADDR_TOPIC, NILE_COMMAND_CLIENT_ADDR_TOPIC] {
				registry.init_network_topic(Topic::new(name.into(), TopicOpenMode::Read, DefTypes::Message), TopicOpenMode::Read);
			}
			(registry.get_topic(NILE_STREAM_CLIENT_ADDR_TOPIC).unwrap().subscribe(),
			 registry.get_topic(NILE_COMMAND_CLIENT_ADDR_TOPIC).unwrap().subscribe())
		};
		StandConnectionConfig::parse(Some("127.0.0.1:9001"), None).unwrap().publish(&registry).await;
		assert_eq!(stream.try_recv().unwrap().get_data(), &ImplTypes::Message("127.0.0.1:9001".into()));
		assert!(matches!(command.try_recv(), Err(tokio::sync::broadcast::error::TryRecvError::Empty)));
	}
}
