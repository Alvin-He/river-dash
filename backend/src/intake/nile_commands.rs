use std::{
	collections::HashMap, ops::Deref, process::exit, sync::LazyLock,
	time::SystemTime,
};

use nile_common::{
	comms::commands::{
		Command, CommandParseError, CommandResponseKind,
		client::{CommandClient, CommandClientError},
		controls::{
			Control, VALVE_FUEL_PRESSURE, VALVE_FUEL_RUN, VALVE_FUEL_VENT,
			VALVE_OXODIZER_FILL, VALVE_OXODIZER_PRESSURE, VALVE_OXODIZER_RUN,
			VALVE_OXODIZER_VENT,
		},
	},
	critical, error, info, warning,
};
use tokio::sync::broadcast::{
	Receiver, Sender,
	error::{RecvError, TryRecvError},
};

use crate::{
	LOG_TAG,
	intake::command_log::{CommandLog, EntryKind},
	stream::schema::TopicOpenMode,
	topics::{
		DefTypes, ImplTypes, Topic, TopicRegistry, TopicRegistryData,
		TopicUpdate,
	},
};

pub const NILE_COMMAND_CLIENT_ADDR_TOPIC: &'static str =
	"nile_stand_command_addr";
pub const NILE_COMMAND_PULSE_TOPIC: &'static str = "nile_stand_command_alive";

pub mod topic_def {
	use super::*;
	pub mod command {
		use super::*;

		pub const NAME: &'static str = "nile_stand_command";

		pub const _IDX_ID: i32 = 0;
		pub const _IDX_CMD: i32 = 1;
		pub const IDX_CMD_SAFE: i32 = 0;
		pub const IDX_CMD_FIRE: i32 = 1;
		pub const IDX_CMD_VALVE_FUEL_PRESSURE: i32 = 2;
		pub const IDX_CMD_VALVE_FUEL_RUN: i32 = 3;
		pub const IDX_CMD_VALVE_FUEL_VENT: i32 = 4;
		pub const IDX_CMD_VALVE_OX_FILL: i32 = 5;
		pub const IDX_CMD_VALVE_OX_PRESSURE: i32 = 6;
		pub const IDX_CMD_VALVE_OX_RUN: i32 = 7;
		pub const IDX_CMD_VALVE_OX_VENT: i32 = 8;
		pub const IDX_CMD_PING: i32 = 9;

		pub const TYPE: LazyLock<DefTypes> = LazyLock::new(|| {
			DefTypes::Group(vec![
				("id".into(), DefTypes::Message),
				(
					"command".into(),
					DefTypes::ADT(HashMap::from([
						(IDX_CMD_SAFE, ("Safe".into(), DefTypes::U32)),
						(
							IDX_CMD_FIRE,
							(
								"Fire".into(),
								DefTypes::Group(vec![
									("burn_time_micros".into(), DefTypes::U64),
									(
										"ignition_offset_micros".into(),
										DefTypes::I64,
									),
									(
										"propellants_offset_micros".into(),
										DefTypes::I64,
									),
								]),
							),
						),
						(
							IDX_CMD_VALVE_FUEL_PRESSURE,
							(
								valve::FUEL_PRESSURE.into(),
								valve::states::TYPE.clone(),
							),
						),
						(
							IDX_CMD_VALVE_FUEL_RUN,
							(
								valve::FUEL_RUN.into(),
								valve::states::TYPE.clone(),
							),
						),
						(
							IDX_CMD_VALVE_FUEL_VENT,
							(
								valve::FUEL_VENT.into(),
								valve::states::TYPE.clone(),
							),
						),
						(
							IDX_CMD_VALVE_OX_FILL,
							(
								valve::OX_FILL.into(),
								valve::states::TYPE.clone(),
							),
						),
						(
							IDX_CMD_VALVE_OX_PRESSURE,
							(
								valve::OX_PRESSURE.into(),
								valve::states::TYPE.clone(),
							),
						),
						(
							IDX_CMD_VALVE_OX_RUN,
							(valve::OX_RUN.into(), valve::states::TYPE.clone()),
						),
						(
							IDX_CMD_VALVE_OX_VENT,
							(
								valve::OX_VENT.into(),
								valve::states::TYPE.clone(),
							),
						),
						(IDX_CMD_PING, ("Ping".into(), DefTypes::Message)),
					])),
				),
			])
		});
	}

	pub mod command_response {
		use super::*;

		pub const NAME: &'static str = "nile_stand_command_response";
		pub const _IDX_ID: u32 = 0;
		pub const _IDX_STATUS_CODE: u32 = 1;
		pub const _IDX_MESSAGE: u32 = 2;

		pub const TYPE: LazyLock<DefTypes> = LazyLock::new(|| {
			DefTypes::Group(vec![
				("id".into(), DefTypes::Message),
				("status_code".into(), DefTypes::U32), // follows HTTP status codes convention
				("message".into(), DefTypes::Message),
			])
		});
	}

	pub mod valve {
		use super::*;

		pub mod states {
			use super::*;
			pub const OPEN: &'static str = "Open";
			pub const IDX_OPEN: i32 = 0;
			pub const CLOSED: &'static str = "Closed";
			pub const IDX_CLOSE: i32 = 1;
			pub const UNKNOWN: &'static str = "Unknown";
			pub const IDX_UNKNOWN: i32 = 2;

			pub const TYPE: LazyLock<DefTypes> = LazyLock::new(|| {
				DefTypes::Enumeration(HashMap::from([
					(IDX_OPEN, valve::states::OPEN.into()),
					(IDX_CLOSE, valve::states::CLOSED.into()),
					(IDX_UNKNOWN, valve::states::UNKNOWN.into()),
				]))
			});
		}

		pub const FUEL_PRESSURE: &'static str = "Valve_Fuel_Pressure";
		pub const FUEL_RUN: &'static str = "Valve_Fuel_Run";
		pub const FUEL_VENT: &'static str = "Valve_Fuel_Vent";
		pub const OX_FILL: &'static str = "Valve_Ox_Fill";
		pub const OX_PRESSURE: &'static str = "Valve_Ox_Pressure";
		pub const OX_RUN: &'static str = "Valve_Ox_Run";
		pub const OX_VENT: &'static str = "Valve_Ox_Vent";
	}
}

macro_rules! update_valve {
	($valve:ident, $publisher:ident, $self:ident, $id:ident, $value:ident) => {
		if let ImplTypes::Enumeration(Some(var)) = &**$value {
			match *var {
				topic_def::valve::states::IDX_OPEN => {
					if $self.send_command($id, Control::OpenValve($valve)) {
						_ = $self.$publisher.send(TopicUpdate::new(
							ImplTypes::Enumeration(Some(
								topic_def::valve::states::IDX_OPEN,
							)),
							SystemTime::now(),
						))
					}
				}
				topic_def::valve::states::IDX_CLOSE => {
					if $self.send_command($id, Control::CloseValve($valve)) {
						_ = $self.$publisher.send(TopicUpdate::new(
							ImplTypes::Enumeration(Some(
								topic_def::valve::states::IDX_CLOSE,
							)),
							SystemTime::now(),
						))
					}
				}
				_ => {
					$self.send_command_response(
						$id,
						400,
						"Incorrect valve control target".into(),
					);
				}
			}
		} else {
			$self.send_command_response(
				$id,
				400,
				format!("Incorrect type of command valve control target"),
			);
		}
	};
}

pub struct NileController {
	client: Option<CommandClient<std::net::TcpStream>>,

	addr_receiver: Receiver<TopicUpdate>,

	// topics
	command_topic: Receiver<TopicUpdate>,
	command_response_topic: Sender<TopicUpdate>,
	pulse_sender: Sender<TopicUpdate>,
	// valves states
	topic_v_f_pres: Sender<TopicUpdate>,
	topic_v_f_run: Sender<TopicUpdate>,
	topic_v_f_vent: Sender<TopicUpdate>,
	topic_v_o_fill: Sender<TopicUpdate>,
	topic_v_o_pres: Sender<TopicUpdate>,
	topic_v_o_run: Sender<TopicUpdate>,
	topic_v_o_vent: Sender<TopicUpdate>,
	// logging
	cmd_log: Option<CommandLog>,
}

impl NileController {
	/// Creates command topics, initializes valve state, and connects available providers.
	pub async fn new(topic_register: TopicRegistry) -> Self {
		let addr_receiver;
		let pulse_sender;
		let command_topic;
		let command_response_topic;
		let topic_v_f_pres;
		let topic_v_f_run;
		let topic_v_f_vent;
		let topic_v_o_fill;
		let topic_v_o_pres;
		let topic_v_o_run;
		let topic_v_o_vent;

		{
			// topic register is held here
			let mut regi = topic_register.lock().await;

			// command set topic
			regi.init_network_topic(
				Topic::new(
					topic_def::command::NAME.into(),
					TopicOpenMode::Read,
					topic_def::command::TYPE.clone(),
				),
				TopicOpenMode::ReadWrite,
			);

			// Seed a safe initial sample so GDT clients that doesn't support
			// uninitialized topics can open it with out issue
			let command_writer = regi
				.get_topic(topic_def::command::NAME)
				.expect("Cmd topic just initialized.")
				.publish();
			_ = command_writer.send(TopicUpdate::new(
				ImplTypes::Group(vec![
					ImplTypes::Message(String::new()),
					ImplTypes::ADT(
						Some(topic_def::command::IDX_CMD_PING),
						Box::new(ImplTypes::Message("seed".into())),
					),
				]),
				SystemTime::now(),
			));

			command_topic = regi
				.get_topic(topic_def::command::NAME)
				.expect("Cmd topic just initialized.")
				.subscribe();

			// command response topics
			regi.init_network_topic(
				Topic::new(
					topic_def::command_response::NAME.into(),
					TopicOpenMode::ReadWrite,
					topic_def::command_response::TYPE.clone(),
				),
				TopicOpenMode::Read,
			);
			command_response_topic = regi
				.get_topic(topic_def::command_response::NAME)
				.expect("Cmd response topic just initialized.")
				.publish();

			// valve state topics
			topic_v_f_pres = Self::init_valve_state_topic(
				&mut regi,
				topic_def::valve::FUEL_PRESSURE,
			);
			topic_v_f_run = Self::init_valve_state_topic(
				&mut regi,
				topic_def::valve::FUEL_RUN,
			);
			topic_v_f_vent = Self::init_valve_state_topic(
				&mut regi,
				topic_def::valve::FUEL_VENT,
			);
			topic_v_o_fill = Self::init_valve_state_topic(
				&mut regi,
				topic_def::valve::OX_FILL,
			);
			topic_v_o_pres = Self::init_valve_state_topic(
				&mut regi,
				topic_def::valve::OX_PRESSURE,
			);
			topic_v_o_run = Self::init_valve_state_topic(
				&mut regi,
				topic_def::valve::OX_RUN,
			);
			topic_v_o_vent = Self::init_valve_state_topic(
				&mut regi,
				topic_def::valve::OX_VENT,
			);

			addr_receiver = if let Some(t) =
				regi.get_topic(NILE_COMMAND_CLIENT_ADDR_TOPIC)
			{
				t.subscribe()
			} else {
				let t = Topic::new(
					NILE_COMMAND_CLIENT_ADDR_TOPIC.to_owned(),
					TopicOpenMode::Read,
					DefTypes::Message,
				);
				let p = t.publish();
				regi.init_network_topic(t, TopicOpenMode::ReadWriteMany);
				// Seed the address so clients can open the topic for writing before
				// an operator has entered an endpoint. Subscribe after seeding so
				// the empty default is not treated as a connection attempt.
				_ = p.send(TopicUpdate::new(
					ImplTypes::Message(String::new()),
					SystemTime::now(),
				));
				regi.get_topic(NILE_COMMAND_CLIENT_ADDR_TOPIC)
					.expect("Command address topic was just initialized.")
					.subscribe()
			};

			pulse_sender =
				if let Some(t) = regi.get_topic(NILE_COMMAND_PULSE_TOPIC) {
					t.publish()
				} else {
					let t = Topic::new(
						NILE_COMMAND_PULSE_TOPIC.to_owned(),
						TopicOpenMode::ReadWrite,
						DefTypes::U32,
					);
					let p = t.publish();
					regi.init_network_topic(t, TopicOpenMode::Read);
					p
				};
		}

		let cmd_log = match CommandLog::open() {
			Ok(l) => Some(l),
			Err(e) => {
				error!(LOG_TAG, "Unable to open command log: {e}");
				None // keep control even if logging is down
			}
		};

		let mut this = Self {
			client: None,
			addr_receiver,
			pulse_sender,
			command_topic,
			command_response_topic,
			topic_v_f_pres,
			topic_v_f_run,
			topic_v_f_vent,
			topic_v_o_fill,
			topic_v_o_pres,
			topic_v_o_run,
			topic_v_o_vent,
			cmd_log,
		};

		// check if we already have an addr
		this.check_addr();

		this
	}

	/// Starts the background task that receives and dispatches stand commands.
	pub fn spawn_cmd_handler(mut self) {
		tokio::spawn(async move {
			let mut addr_receiver_open = true;
			loop {
				tokio::select! {
					update = self.command_topic.recv() => match update {
						Ok(update) => self.handle_command_update(update),
						Err(RecvError::Closed) => {
							error!(LOG_TAG, "NILE Command topic closed.");
							break;
						}
						Err(RecvError::Lagged(n)) => {
							warning!(LOG_TAG, "NILE Command topic lagged {n}")
						}
					},
					address = self.addr_receiver.recv(), if addr_receiver_open => match address {
						Ok(address) => self.handle_addr_update(address),
						Err(RecvError::Closed) => {
							warning!(LOG_TAG, "NILE Command addr receiver closed.");
							addr_receiver_open = false;
						}
						Err(RecvError::Lagged(n)) => {
							warning!(LOG_TAG, "NILE Command addr receiver lagged by {n}");
						}
					}
				}
			}
			info!(LOG_TAG, "NILE Command Handler shutting down.");
		});
	}

	/// Creates a readable valve state topic initialized to the unknown state.
	#[inline]
	fn init_valve_state_topic(
		reg_held: &mut TopicRegistryData,
		name: impl AsRef<str>,
	) -> Sender<TopicUpdate> {
		reg_held.init_network_topic(
			Topic::new(
				name.as_ref().to_owned(),
				TopicOpenMode::ReadWrite,
				topic_def::valve::states::TYPE.clone(),
			),
			TopicOpenMode::Read,
		);

		let topic = reg_held
			.get_topic(name)
			.expect("Valve State topic just initialized");

		let publisher = topic.publish();

		_ = publisher.send(TopicUpdate::new(
			ImplTypes::Enumeration(Some(topic_def::valve::states::IDX_UNKNOWN)),
			SystemTime::now(),
		));

		publisher
	}

	/// Publishes a command response and records it in the command log.
	#[inline]
	fn send_command_response(&self, id: &String, code: u32, message: String) {
		self.log_entry(EntryKind::Reply, id, &code.to_string(), &message);
		if code >= 300 {
			error!(
				LOG_TAG,
				"Command Error: ID: {id} Code: {code} Msg: {message}"
			);
		}

		_ = self.command_response_topic.send(TopicUpdate::new(
			ImplTypes::Group(vec![
				ImplTypes::Message(id.to_owned()),
				ImplTypes::U32(code),
				ImplTypes::Message(message),
			]),
			SystemTime::now(),
		));
	}

	/// Checks for a queued stand address update and handles receiver failures.
	#[inline]
	fn check_addr(&mut self) {
		match self.addr_receiver.try_recv() {
			Ok(address) => self.handle_addr_update(address),
			Err(TryRecvError::Closed) => {
				warning!(LOG_TAG, "NILE Command addr receiver closed.");
				if self.client.is_none() {
					critical!(
						LOG_TAG,
						"NILE Command no addr provider exists. Unable to communicate to stand."
					);
					exit(1);
				}
			}
			Err(TryRecvError::Empty) => {}
			Err(TryRecvError::Lagged(n)) => {
				error!(LOG_TAG, "NILE Command addr receiver lagged by {n}");
			}
		}
	}

	/// Reconnects the command client from an address update and publishes its status.
	fn handle_addr_update(&mut self, update: TopicUpdate) {
		if let ImplTypes::Message(addr) = update.get_data() {
			// Replacing the option drops any previous client connection.
			self.client = match CommandClient::connect(addr) {
				Ok(client) => {
					info!(LOG_TAG, "Connected to CommandClient at {addr}");
					Some(client)
				}
				Err(e) => {
					error!(
						LOG_TAG,
						"Unable to connect to client at {addr}: {e}"
					);
					None
				}
			};
		} else {
			warning!(LOG_TAG, "NILE Command addr receiver got incorrect type.");
		}

		let pulse = if self.client.is_some() { 1 } else { 0 };
		_ = self
			.pulse_sender
			.send(TopicUpdate::new(ImplTypes::U32(pulse), SystemTime::now()));
	}

	/// Sends a typed command to the stand and returns whether it succeeded.
	#[inline]
	fn send_command(&mut self, id: &String, cmd: impl Command) -> bool {
		let client = if let Some(c) = &mut self.client {
			c
		} else {
			self.send_command_response(
				id,
				502,
				"NILE Command client disconnected".into(),
			);
			return false;
		};

		match client.send_command(cmd) {
			Ok(resp) => {
				match resp.kind {
					// 200
					CommandResponseKind::Success => {
						self.send_command_response(id, 200, "Success".into());
						true
					}
					// 404
					CommandResponseKind::ParseError(
						CommandParseError::UnrecognizedId(cmd_id),
					) => {
						self.send_command_response(
							id,
							404,
							format!(
								"Command with ID {} does not exist",
								cmd_id.0
							),
						);
						false
					}
					// 400
					CommandResponseKind::ParseError(
						CommandParseError::MalformedCommandData(e),
					) => {
						self.send_command_response(
							id,
							400,
							format!("Bad Command data: {e}"),
						);
						false
					}
					// 502
					CommandResponseKind::IoError(e) => {
						self.send_command_response(
							id,
							502,
							format!("Stand IO Error: {e}"),
						);
						false
					}
					// 500
					CommandResponseKind::Other(e) => {
						self.send_command_response(
							id,
							502,
							format!("Stand Encountered Error: {e}"),
						);
						false
					}
				}
			}
			Err(e) => match e {
				// 502
				CommandClientError::Io(e) => {
					self.send_command_response(
						id,
						502,
						format!("Server IO Error: {e}",),
					);
					false
				}
				// 500
				CommandClientError::Serial(e) => {
					self.send_command_response(
						id,
						500,
						format!("Server Encountered Error: {e}",),
					);
					false
				}
			},
		}
	}

	/// Decodes a command topic value and dispatches the matching stand operation.
	#[inline]
	fn match_cmd(&mut self, id: &String, adt: &ImplTypes) {
		match adt {
			ImplTypes::ADT(Some(topic_def::command::IDX_CMD_PING), _) => {
				if !id.is_empty() {
					self.send_command_response(id, 200, "Ping received".into());
				}
			}
			ImplTypes::ADT(Some(topic_def::command::IDX_CMD_SAFE), _) => {
				self.send_command(id, Control::Safe);
			}
			ImplTypes::ADT(
				Some(topic_def::command::IDX_CMD_FIRE),
				firing_params,
			) => {
				if let ImplTypes::Group(params) = firing_params.deref() {
					match params.as_slice() {
						[
							ImplTypes::U64(burn_time_micros),
							ImplTypes::I64(ignition_offset_micros),
							ImplTypes::I64(propellants_offset_micros),
						] => {
							self.send_command(
								id,
								Control::Fire {
									burn_time_micros: *burn_time_micros,
									ignition_offset_micros:
										*ignition_offset_micros,
									propellants_offset_micros:
										*propellants_offset_micros,
								},
							);
						}

						_ => {
							self.send_command_response(
								id,
								400,
								format!("Invalid command firing parameters"),
							);
						}
					}
				} else {
					self.send_command_response(
						id,
						400,
						format!("Incorrect type of command firing parameters"),
					);
				};
			}
			ImplTypes::ADT(
				Some(topic_def::command::IDX_CMD_VALVE_FUEL_PRESSURE),
				value,
			) => {
				update_valve!(
					VALVE_FUEL_PRESSURE,
					topic_v_f_pres,
					self,
					id,
					value
				);
			}
			ImplTypes::ADT(
				Some(topic_def::command::IDX_CMD_VALVE_FUEL_RUN),
				value,
			) => {
				update_valve!(VALVE_FUEL_RUN, topic_v_f_run, self, id, value);
			}
			ImplTypes::ADT(
				Some(topic_def::command::IDX_CMD_VALVE_FUEL_VENT),
				value,
			) => {
				update_valve!(VALVE_FUEL_VENT, topic_v_f_vent, self, id, value);
			}
			ImplTypes::ADT(
				Some(topic_def::command::IDX_CMD_VALVE_OX_FILL),
				value,
			) => {
				update_valve!(
					VALVE_OXODIZER_FILL,
					topic_v_o_fill,
					self,
					id,
					value
				);
			}
			ImplTypes::ADT(
				Some(topic_def::command::IDX_CMD_VALVE_OX_PRESSURE),
				value,
			) => {
				update_valve!(
					VALVE_OXODIZER_PRESSURE,
					topic_v_o_pres,
					self,
					id,
					value
				);
			}
			ImplTypes::ADT(
				Some(topic_def::command::IDX_CMD_VALVE_OX_RUN),
				value,
			) => {
				update_valve!(
					VALVE_OXODIZER_RUN,
					topic_v_o_run,
					self,
					id,
					value
				);
			}
			ImplTypes::ADT(
				Some(topic_def::command::IDX_CMD_VALVE_OX_VENT),
				value,
			) => {
				update_valve!(
					VALVE_OXODIZER_VENT,
					topic_v_o_vent,
					self,
					id,
					value
				);
			}

			_ => {
				self.send_command_response(id, 404, format!("Unknown Command"))
			}
		}
	}

	/// Validates and dispatches a newly received command topic update.
	#[inline]
	fn handle_command_update(&mut self, update: TopicUpdate) {
		match update.get_data() {
			ImplTypes::Group(g) => match g.as_slice() {
				[ImplTypes::Message(id), adt] => {
					let (name, data) = describe_cmd(adt);
					self.log_entry(EntryKind::Command, id, &name, &data);
					self.match_cmd(id, adt);
				}
				_ => {
					error!(LOG_TAG, "Invalid command struct");
				}
			},
			_ => {
				error!(LOG_TAG, "Incorrect type of command struct");
			}
		}
	}

	/// Writes a command or response row when command logging is available.
	#[inline]
	fn log_entry(&self, kind: EntryKind, id: &str, name: &str, data: &str) {
		if let Some(log) = &self.cmd_log {
			if let Err(e) = log.write(kind, id, name, data) {
				warning!(LOG_TAG, "Failed to write command log: {e}");
			}
		}
	}
}

/// Formats a command topic value as a name and compact data string for logging.
fn describe_cmd(adt: &ImplTypes) -> (String, String) {
	use topic_def::{command as c, valve};

	match adt {
		ImplTypes::ADT(Some(c::IDX_CMD_SAFE), _) => {
			("Safe".into(), String::new())
		}

		ImplTypes::ADT(Some(c::IDX_CMD_FIRE), params) => {
			let data = match params.deref() {
				ImplTypes::Group(p) => match p.as_slice() {
					[
						ImplTypes::U64(burn),
						ImplTypes::I64(ign),
						ImplTypes::I64(prop),
					] => format!(
						"burn_time_micros={burn};ignition_offset_micros={ign};propellants_offset_micros={prop}"
					),
					_ => "invalid params".into(),
				},
				_ => "invalid params type".into(),
			};
			("Fire".into(), data)
		}

		ImplTypes::ADT(Some(idx), value) => {
			let name = match *idx {
				c::IDX_CMD_VALVE_FUEL_PRESSURE => valve::FUEL_PRESSURE,
				c::IDX_CMD_VALVE_FUEL_RUN => valve::FUEL_RUN,
				c::IDX_CMD_VALVE_FUEL_VENT => valve::FUEL_VENT,
				c::IDX_CMD_VALVE_OX_FILL => valve::OX_FILL,
				c::IDX_CMD_VALVE_OX_PRESSURE => valve::OX_PRESSURE,
				c::IDX_CMD_VALVE_OX_RUN => valve::OX_RUN,
				c::IDX_CMD_VALVE_OX_VENT => valve::OX_VENT,
				_ => return ("Unknown".into(), format!("idx={idx}")),
			};
			let state = match &**value {
				ImplTypes::Enumeration(Some(s)) => match *s {
					valve::states::IDX_OPEN => valve::states::OPEN,
					valve::states::IDX_CLOSE => valve::states::CLOSED,
					_ => valve::states::UNKNOWN,
				},
				_ => "invalid type",
			};
			(name.into(), state.into())
		}

		_ => ("Unknown".into(), String::new()),
	}
}
