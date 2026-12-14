use itertools::Itertools;
use nile_common::log::Severity;
use nile_common::{info, log};
use std::{
	collections::HashMap,
	ops::{Deref, DerefMut},
	sync::Arc,
	time::SystemTime,
};
use tokio::sync::{
	Mutex,
	broadcast::{self, error::RecvError},
};

use crate::stream::{
	replication::{JSONMsg, ReplicationServer},
	schema::{
		AdtD, AdtU, DataType, EnumD, EnumU, GroupD, GroupU, MessageD, MessageU,
		NetworkStreamMessageS, NetworkStreamMessageType, NumberBigIntegerU,
		NumberDecimalU, NumberNorIntegerU, NumberSizedD, RawJson, TopicD,
		TopicOpenMode, TopicU, TopicValueU, TypedValueD,
	},
};
use crate::{BROADCAST_CHANNEL_SIZE, LOG_TAG};

mod stream_log;

#[derive(Debug, Clone, PartialEq)]
pub enum DefTypes {
	F32,
	F64,

	I16,
	I32,
	I64,

	U16,
	U32,
	U64,

	Message,

	Enumeration(HashMap<i32, String>),
	Record(Vec<(String, DefTypes)>),
	ADT(HashMap<i32, (String, DefTypes)>),

	Group(Vec<(String, DefTypes)>),
}

impl From<&DefTypes> for DataType {
	fn from(value: &DefTypes) -> Self {
		match value {
			DefTypes::F32 => DataType::F32,
			DefTypes::F64 => DataType::F64,
			DefTypes::I16 => DataType::I16,
			DefTypes::I32 => DataType::I32,
			DefTypes::I64 => DataType::I64,
			DefTypes::U16 => DataType::U16,
			DefTypes::U32 => DataType::U32,
			DefTypes::U64 => DataType::U64,
			DefTypes::Message => DataType::Message,
			DefTypes::Enumeration(_) => DataType::Enum,
			DefTypes::Record(_) => DataType::Record,
			DefTypes::ADT(_) => DataType::ADT,
			DefTypes::Group(_) => DataType::Group,
		}
	}
}

impl From<&DefTypes> for ImplTypes {
	fn from(value: &DefTypes) -> Self {
		match value {
			DefTypes::F32 => ImplTypes::F32(0.0),
			DefTypes::F64 => ImplTypes::F64(0.0),
			DefTypes::I16 => ImplTypes::I16(0),
			DefTypes::I32 => ImplTypes::I32(0),
			DefTypes::I64 => ImplTypes::I64(0),
			DefTypes::U16 => ImplTypes::U16(0),
			DefTypes::U32 => ImplTypes::U32(0),
			DefTypes::U64 => ImplTypes::U64(0),
			DefTypes::Message => ImplTypes::Message("".to_owned()),
			DefTypes::Enumeration(_) => ImplTypes::Enumeration(None),
			DefTypes::Record(v) => ImplTypes::Record(
				v.iter().map(|(_, field)| field.into()).collect(),
			),
			// Use an initialized placeholder for an unset variant.
			DefTypes::ADT(_) => ImplTypes::ADT(
				None,
				Box::new(ImplTypes::Message(String::new())),
			),
			DefTypes::Group(v) => ImplTypes::Group(
				v.iter().map(|(_, field)| field.into()).collect(),
			),
		}
	}
}

impl DefTypes {
	fn network_serialize_declare(
		&self,
	) -> Result<Box<serde_json::value::RawValue>, serde_json::Error> {
		match self {
			DefTypes::F32
			| DefTypes::F64
			| DefTypes::I16
			| DefTypes::I32
			| DefTypes::I64
			| DefTypes::U16
			| DefTypes::U32
			| DefTypes::U64 => serde_json::value::to_raw_value(&NumberSizedD {}),
			DefTypes::Message => serde_json::value::to_raw_value(&MessageD {}),
			DefTypes::Enumeration(e) => {
				serde_json::value::to_raw_value(&EnumD {
					variants: e
						.iter()
						.map(|(i, n)| (*i, n.as_ref()))
						.collect::<Vec<_>>()
						.into(),
				})
			}
			DefTypes::Group(items) | DefTypes::Record(items) => {
				serde_json::value::to_raw_value(
					&items
						.iter()
						.map(|(name, t)| {
							Ok(TypedValueD {
								data_type: t.into(),
								name: name.as_ref(),
								value: t.network_serialize_declare()?,
							})
						})
						.try_collect::<_, Vec<TypedValueD>, _>()?,
				)
			}
			DefTypes::ADT(variants) => serde_json::value::to_raw_value(&AdtD {
				variants: variants
					.iter()
					.map(|(i, (name, t))| {
						Ok((
							*i,
							TypedValueD {
								data_type: t.into(),
								name: name.as_ref(),
								value: t.network_serialize_declare()?,
							},
						))
					})
					.try_collect()?,
			}),
		}
	}

	fn network_deserialize_declare(
		data_type: DataType,
		value: RawJson,
	) -> Result<DefTypes, serde_json::Error> {
		Ok(match data_type {
			DataType::I16 => DefTypes::I16,
			DataType::I32 => DefTypes::I32,
			DataType::I64 => DefTypes::I64,
			DataType::U16 => DefTypes::U16,
			DataType::U32 => DefTypes::U32,
			DataType::U64 => DefTypes::U64,
			DataType::F32 => DefTypes::F32,
			DataType::F64 => DefTypes::F64,
			DataType::Message => DefTypes::Message,
			DataType::Enum => DefTypes::Enumeration(HashMap::from_iter(
				serde_json::from_str::<EnumD>(value.get())?
					.variants
					.into_iter()
					.map(|v| (v.0, v.1.to_owned())),
			)),
			DataType::Group => DefTypes::Group(
				serde_json::from_str::<GroupD>(value.get())?
					.into_iter()
					.map(|v| {
						Ok((
							v.name.to_owned(),
							Self::network_deserialize_declare(
								v.data_type,
								v.value,
							)?,
						))
					})
					.try_collect()?,
			),
			DataType::Record => DefTypes::Record(
				serde_json::from_str::<GroupD>(value.get())?
					.into_iter()
					.map(|v| {
						Ok((
							v.name.to_owned(),
							Self::network_deserialize_declare(
								v.data_type,
								v.value,
							)?,
						))
					})
					.try_collect()?,
			),
			DataType::ADT => DefTypes::ADT(HashMap::from_iter(
				serde_json::from_str::<AdtD>(value.get())?
					.variants
					.into_iter()
					.map(|(i, val)| {
						Ok((
							i,
							(
								val.name.to_owned(),
								Self::network_deserialize_declare(
									val.data_type,
									val.value,
								)?,
							),
						))
					})
					.try_collect::<_, Vec<(i32, (String, Self))>, _>()?,
			)),
		})
	}
}

#[derive(Debug, Clone, PartialEq)]
pub enum ImplTypes {
	F32(f32),
	F64(f64),

	I16(i16),
	I32(i32),
	I64(i64),

	U16(u16),
	U32(u32),
	U64(u64),

	Message(String),

	Enumeration(Option<i32>),
	Record(Vec<ImplTypes>),
	ADT(Option<i32>, Box<ImplTypes>),

	Group(Vec<ImplTypes>),
}

impl From<&ImplTypes> for DataType {
	fn from(value: &ImplTypes) -> Self {
		match value {
			ImplTypes::F32(_) => DataType::F32,
			ImplTypes::F64(_) => DataType::F64,
			ImplTypes::I16(_) => DataType::I16,
			ImplTypes::I32(_) => DataType::I32,
			ImplTypes::I64(_) => DataType::I64,
			ImplTypes::U16(_) => DataType::U16,
			ImplTypes::U32(_) => DataType::U32,
			ImplTypes::U64(_) => DataType::U64,
			ImplTypes::Message(_) => DataType::Message,
			ImplTypes::Enumeration(_) => DataType::Enum,
			ImplTypes::Record(_) => DataType::Record,
			ImplTypes::ADT(_, _) => DataType::ADT,
			ImplTypes::Group(_) => DataType::Group,
		}
	}
}

impl ImplTypes {
	/// Decode a network update using its declaration and construct the value.
	pub fn network_deserialize_update(
		definition: &DefTypes,
		value: RawJson,
	) -> Result<Self, serde_json::Error> {
		match definition {
			DefTypes::Group(fields) | DefTypes::Record(fields) => {
				let values = serde_json::from_str::<GroupU>(value.get())?;
				if values.len() != fields.len() {
					return Err(
						<serde_json::Error as serde::de::Error>::custom(
							format!(
								"Group update length mismatch: {}, {}",
								fields.len(),
								values.len()
							),
						),
					);
				}

				let decoded = fields
					.iter()
					.zip(values)
					.map(|((_, field), value)| {
						Self::network_deserialize_update(field, value)
					})
					.try_collect()?;
				Ok(match definition {
					DefTypes::Group(_) => ImplTypes::Group(decoded),
					DefTypes::Record(_) => ImplTypes::Record(decoded),
					_ => unreachable!(),
				})
			}
			DefTypes::ADT(variants) => {
				let update = serde_json::from_str::<AdtU>(value.get())?;
				let Some(variant) = update.variant else {
					return Ok(ImplTypes::ADT(
						None,
						Box::new(ImplTypes::Message(String::new())),
					));
				};
				let Some((_, payload_definition)) = variants.get(&variant)
				else {
					return Err(
						<serde_json::Error as serde::de::Error>::custom(
							format!("Unknown ADT variant: {variant}"),
						),
					);
				};
				let payload = match update.value {
					Some(value) => Self::network_deserialize_update(
						payload_definition,
						value,
					)?,
					None => payload_definition.into(),
				};
				Ok(ImplTypes::ADT(Some(variant), Box::new(payload)))
			}
			_ => {
				let mut decoded: ImplTypes = definition.into();
				decoded.apply_network_update(value)?;
				Ok(decoded)
			}
		}
	}

	pub fn network_serialize_update(
		&self,
	) -> Result<RawJson, serde_json::Error> {
		match self {
			ImplTypes::F32(v) => {
				serde_json::value::to_raw_value(&NumberDecimalU {
					decimal: *v as f64,
				})
			}
			ImplTypes::F64(v) => {
				serde_json::value::to_raw_value(&NumberDecimalU { decimal: *v })
			}
			ImplTypes::I16(i) => {
				serde_json::value::to_raw_value(&NumberNorIntegerU {
					int: *i as i64,
				})
			}
			ImplTypes::I32(i) => {
				serde_json::value::to_raw_value(&NumberNorIntegerU {
					int: *i as i64,
				})
			}
			ImplTypes::I64(i) => {
				serde_json::value::to_raw_value(&NumberBigIntegerU {
					big: *i as i128,
				})
			}
			ImplTypes::U16(i) => {
				serde_json::value::to_raw_value(&NumberNorIntegerU {
					int: *i as i64,
				})
			}
			ImplTypes::U32(i) => {
				serde_json::value::to_raw_value(&NumberNorIntegerU {
					int: *i as i64,
				})
			}
			ImplTypes::U64(i) => {
				serde_json::value::to_raw_value(&NumberBigIntegerU {
					big: *i as i128,
				})
			}
			ImplTypes::Message(s) => {
				serde_json::value::to_raw_value(&MessageU { str: s.clone() })
			}
			ImplTypes::Enumeration(i) => {
				serde_json::value::to_raw_value(&EnumU { variant: *i })
			}
			ImplTypes::Record(items) => serde_json::value::to_raw_value(
				&items
					.iter()
					.map(|x| x.network_serialize_update())
					.try_collect::<_, GroupU, _>()?,
			),
			ImplTypes::Group(items) => serde_json::value::to_raw_value(
				&items
					.iter()
					.map(|x| x.network_serialize_update())
					.try_collect::<_, GroupU, _>()?,
			),
			ImplTypes::ADT(i, v) => serde_json::value::to_raw_value(&AdtU {
				variant: *i,
				value: if i.is_some() {
					Some(v.network_serialize_update()?)
				} else {
					None
				},
			}),
		}
	}

	fn apply_network_update(
		&mut self,
		value: RawJson,
	) -> Result<(), serde_json::Error> {
		match self {
			ImplTypes::F32(f) => {
				*f = serde_json::from_str::<NumberDecimalU>(value.get())?
					.decimal as f32
			}
			ImplTypes::F64(f) => {
				*f =
					serde_json::from_str::<NumberDecimalU>(value.get())?.decimal
			}
			ImplTypes::I16(i) => {
				*i = serde_json::from_str::<NumberNorIntegerU>(value.get())?.int
					as i16
			}
			ImplTypes::I32(i) => {
				*i = serde_json::from_str::<NumberNorIntegerU>(value.get())?.int
					as i32
			}
			ImplTypes::I64(i) => {
				*i = serde_json::from_str::<NumberBigIntegerU>(value.get())?.big
					as i64
			}
			ImplTypes::U16(u) => {
				*u = serde_json::from_str::<NumberNorIntegerU>(value.get())?.int
					as u16
			}
			ImplTypes::U32(u) => {
				*u = serde_json::from_str::<NumberNorIntegerU>(value.get())?.int
					as u32
			}
			ImplTypes::U64(u) => {
				*u = serde_json::from_str::<NumberBigIntegerU>(value.get())?.big
					as u64
			}
			ImplTypes::Message(s) => {
				let temp = serde_json::from_str::<MessageU>(value.get())?.str;
				s.clone_from(&temp);
			}
			ImplTypes::Enumeration(i) => {
				*i = serde_json::from_str::<EnumU>(value.get())?.variant
			}
			ImplTypes::Record(items) => {
				let values = serde_json::from_str::<GroupU>(value.get())?;
				if values.len() != items.len() {
					return Err(
						<serde_json::Error as serde::de::Error>::custom(
							format!(
								"Record update length mismatch: {}, {}",
								items.len(),
								values.len()
							),
						),
					);
				}
				for (value, item) in
					values.into_iter().zip::<&mut Vec<ImplTypes>>(items.into())
				{
					item.apply_network_update(value)?
				}
			}
			ImplTypes::Group(items) => {
				let values = serde_json::from_str::<GroupU>(value.get())?;
				if values.len() != items.len() {
					return Err(
						<serde_json::Error as serde::de::Error>::custom(
							format!(
								"Group update length mismatch: {}, {}",
								items.len(),
								values.len()
							),
						),
					);
				}
				for (value, item) in
					values.into_iter().zip::<&mut Vec<ImplTypes>>(items.into())
				{
					item.apply_network_update(value)?
				}
			}
			ImplTypes::ADT(i, data) => {
				let adt = serde_json::from_str::<AdtU>(value.get())?;
				*i = adt.variant;
				if let Some(v) = adt.value {
					data.apply_network_update(v)?
				};
			}
		};
		Ok(())
	}
}

macro_rules! impl_try_from_for_type {
	($t: ty, $v: ident) => {
		impl TryFrom<ImplTypes> for $t {
			type Error = &'static str;

			fn try_from(value: ImplTypes) -> Result<Self, Self::Error> {
				match value {
					ImplTypes::$v(v) => Ok(v),
					_ => Err("Bad Type"),
				}
			}
		}
	};
}

impl_try_from_for_type!(i16, I16);
impl_try_from_for_type!(i32, I32);
impl_try_from_for_type!(i64, I64);
impl_try_from_for_type!(u16, U16);
impl_try_from_for_type!(u32, U32);
impl_try_from_for_type!(u64, U64);
impl_try_from_for_type!(f32, F32);
impl_try_from_for_type!(f64, F64);
impl_try_from_for_type!(String, Message);

#[derive(Debug, Clone)]
#[repr(transparent)]
pub struct Wrapper<T>(pub T);
impl<T> Deref for Wrapper<T> {
	type Target = T;

	fn deref(&self) -> &Self::Target {
		&self.0
	}
}
impl<T> DerefMut for Wrapper<T> {
	fn deref_mut(&mut self) -> &mut Self::Target {
		&mut self.0
	}
}
impl<T: TryFrom<i32>> TryFrom<i32> for Wrapper<T> {
	type Error = T::Error;

	fn try_from(value: i32) -> Result<Self, Self::Error> {
		Ok(Self(value.try_into()?))
	}
}

impl<T: TryFrom<i32>> TryFrom<ImplTypes> for Wrapper<T> {
	type Error = &'static str;

	fn try_from(value: ImplTypes) -> Result<Self, Self::Error> {
		match value {
			ImplTypes::Enumeration(Some(v)) => {
				Ok(v.try_into().map_err(|_| "Bad Variant")?)
			}
			_ => Err("Bad Type"),
		}
	}
}
impl<T: TryFrom<ImplTypes>> TryFrom<ImplTypes> for Vec<T> {
	type Error = &'static str;

	fn try_from(value: ImplTypes) -> Result<Self, Self::Error> {
		match value {
			ImplTypes::Record(v) | ImplTypes::Group(v) => Ok(v
				.into_iter()
				.map(|x| x.try_into())
				.try_collect()
				.map_err(|_| "Bad Conversion")?),
			_ => Err("Bad Type"),
		}
	}
}

#[derive(Debug, Clone, PartialEq)]
pub struct TopicUpdate {
	data: ImplTypes,
	ts: SystemTime,
	from_network: bool,
}

impl TopicUpdate {
	pub const fn new(data: ImplTypes, ts: SystemTime) -> Self {
		Self {
			data,
			ts,
			from_network: false,
		}
	}

	pub const fn get_data(&self) -> &ImplTypes {
		&self.data
	}

	pub const fn get_timestamp(&self) -> &SystemTime {
		&self.ts
	}

	pub fn clone_as<T: TryFrom<ImplTypes, Error = &'static str>>(
		&self,
	) -> Result<T, &'static str> {
		self.data.clone().try_into()
	}

	pub fn try_set_data(
		&mut self,
		data: ImplTypes,
		ts: SystemTime,
	) -> Result<&Self, &'static str> {
		if Into::<DataType>::into(&self.data) != (&data).into() {
			return Err("Not the same type!");
		}

		self.data = data;
		self.ts = ts;
		self.from_network = false;

		Ok(self)
	}

	pub fn network_serialize_update_msg(
		&self,
		topic_name: impl AsRef<str>,
	) -> Result<JSONMsg, serde_json::Error> {
		serde_json::to_string(&NetworkStreamMessageS {
			name: topic_name.as_ref(),
			message_type: NetworkStreamMessageType::Update,
			data: serde_json::value::to_raw_value::<TopicU>(&TopicU::Value(
				TopicValueU {
					data: self.data.network_serialize_update()?,
					ts: self.ts,
				},
			))?,
		})
		.map(|v| v.into())
	}
}

#[derive(Debug)]
pub struct Topic {
	name: String,
	mode: TopicOpenMode,
	def: DefTypes,
	stream: broadcast::Sender<TopicUpdate>,
	latest_update: Arc<Mutex<Option<TopicUpdate>>>,
	peer_mode: Option<TopicOpenMode>,
}

impl Topic {
	pub fn new(
		name: String,
		mode: TopicOpenMode,
		definition: DefTypes,
	) -> Self {
		Self {
			name,
			mode,
			def: definition,
			peer_mode: None,
			stream: broadcast::Sender::new(BROADCAST_CHANNEL_SIZE),
			latest_update: Arc::new(Mutex::new(None)),
		}
	}

	pub const fn get_name(&self) -> &str {
		self.name.as_str()
	}

	pub const fn get_mode(&self) -> &TopicOpenMode {
		&self.mode
	}

	pub fn subscribe(&self) -> broadcast::Receiver<TopicUpdate> {
		self.stream.subscribe()
	}

	pub fn publish(&self) -> broadcast::Sender<TopicUpdate> {
		self.stream.clone()
	}

	fn replicate_network(&self, server: &ReplicationServer) {
		let mut rx = self.stream.subscribe();
		let tx = server.publish_outgoing();
		let name = self.name.clone();
		let latest_update = self.latest_update.clone();

		tokio::spawn(async move {
			loop {
				match rx.recv().await {
					Ok(u) => {
						*latest_update.lock().await = Some(u.clone());
						if u.from_network {
							continue;
						}
						let json = u.network_serialize_update_msg(&name);
						match json {
							Ok(bytes) => _ = tx.send(bytes),
							Err(e) => {
								log!(
									Severity::Error,
									LOG_TAG,
									"Topic: Unable to serialize update: {e}"
								);
							}
						}
					}
					Err(RecvError::Closed) => {
						log!(
							Severity::Error,
							LOG_TAG,
							"Topic Dead: Self Rx Stream Closed."
						);
						break;
					}
					Err(RecvError::Lagged(n)) => {
						log!(
							Severity::Warning,
							LOG_TAG,
							"Topic Dead: Topic self stream lagged {n}"
						);
					}
				}
			}
		});
	}

	pub fn network_serialize_declare_msg(
		&self,
	) -> Result<JSONMsg, serde_json::Error> {
		serde_json::to_string(&NetworkStreamMessageS {
			name: &self.name,
			message_type: NetworkStreamMessageType::Declare,
			data: serde_json::value::to_raw_value::<TopicD>(&TopicD {
				name: self.name.as_ref(),
				mode: self.peer_mode.clone().unwrap_or(TopicOpenMode::Read),
				data_type: (&self.def).into(),
				declaration: self.def.network_serialize_declare()?,
			})?,
		})
		.map(|s| s.into())
	}
	pub fn network_deserialize_declare(
		value: RawJson,
	) -> Result<Self, serde_json::Error> {
		let d = serde_json::from_str::<TopicD>(value.get())?;

		Ok(Self::new(
			d.name.to_owned(),
			d.mode,
			DefTypes::network_deserialize_declare(d.data_type, d.declaration)?,
		))
	}

	pub async fn network_deserialize_update(
		&self,
		value: RawJson,
	) -> Result<(), serde_json::Error> {
		if serde_json::from_str::<serde_json::Value>(value.get())?
			== serde_json::Value::Object(Default::default())
		{
			return Ok(());
		}

		let topic_value_u = serde_json::from_str::<TopicValueU>(value.get())?;
		let update = TopicUpdate {
			data: ImplTypes::network_deserialize_update(
				&self.def,
				topic_value_u.data,
			)?,
			ts: topic_value_u.ts,
			from_network: true,
		};
		*self.latest_update.lock().await = Some(update.clone());
		// Make peer updates visible to local consumers (for example, the NILE
		// command handler) without reflecting them back to the network.
		let _ = self.stream.send(update);

		Ok(())
	}

	async fn network_serialize_latest_update_msg(
		&self,
	) -> Result<Option<JSONMsg>, serde_json::Error> {
		let update = self.latest_update.lock().await.clone();
		update
			.map(|u| u.network_serialize_update_msg(&self.name))
			.transpose()
	}
}

#[derive(Debug)]
pub struct TopicRegistryData {
	network_topics: HashMap<String, Arc<Topic>>,
	local_topics: HashMap<String, Arc<Topic>>,
	rc_server: ReplicationServer,
	tx: broadcast::Sender<JSONMsg>,
}

impl TopicRegistryData {
	pub fn init_local_topic(&mut self, topic: Topic) -> &mut Self {
		self.local_topics
			.insert(topic.get_name().into(), topic.into());
		self
	}

	pub fn init_network_topic(
		&mut self,
		mut topic: Topic,
		peer_mode: TopicOpenMode,
	) -> &mut Self {
		// Declear topic otn
		self.send_topic_declare(&mut topic, peer_mode);

		// Replicate topic otn
		topic.replicate_network(&self.rc_server);
		stream_log::spawn(topic.name.clone(), &topic.def, topic.subscribe());
		self.network_topics
			.insert(topic.get_name().into(), topic.into());

		self
	}

	pub fn get_topic(&self, name: impl AsRef<str>) -> Option<Arc<Topic>> {
		self.network_topics
			.get(name.as_ref())
			.or_else(|| self.local_topics.get(name.as_ref()))
			.map(|v| v.clone())
	}

	fn send_topic_declare(&self, topic: &mut Topic, peer_mode: TopicOpenMode) {
		topic.peer_mode = Some(peer_mode);
		let msg = match topic.network_serialize_declare_msg() {
			Ok(v) => v,
			Err(e) => {
				log!(
					Severity::Error,
					LOG_TAG,
					"Topic: Unable to serialize declare: {e}"
				);
				return;
			}
		};

		_ = self.tx.send(msg);
	}
}

#[derive(Debug, Clone)]
#[repr(transparent)]
pub struct TopicRegistry(Arc<Mutex<TopicRegistryData>>);
impl Deref for TopicRegistry {
	type Target = Mutex<TopicRegistryData>;

	fn deref(&self) -> &Self::Target {
		self.0.as_ref()
	}
}

impl TopicRegistry {
	pub fn new(rc_server: &ReplicationServer) -> Self {
		let this = Self(Arc::new(Mutex::new(TopicRegistryData {
			network_topics: HashMap::new(),
			local_topics: HashMap::new(),
			tx: rc_server.publish_outgoing(),
			rc_server: rc_server.clone(),
		})));
		this.replicate_rx();
		this.watch_bootstrap();
		this
	}

	fn replicate_rx(&self) {
		let this = self.clone();
		tokio::spawn(async move {
			let mut rx = { this.lock().await.rc_server.subscribe_incoming() };

			loop {
				match rx.recv().await {
					Ok(msg) => {
						let deserialized = match serde_json::from_str::<
							NetworkStreamMessageS,
						>(&msg)
						{
							Ok(m) => m,
							Err(e) => {
								log!(
									Severity::Error,
									LOG_TAG,
									"Topic Registry: Unable to deserialize message! {e}"
								);
								continue;
							}
						};

						match deserialized.message_type {
							NetworkStreamMessageType::Update => {
								let topic = {
									let lock = this.lock().await;
									if let Some(t) = lock
										.network_topics
										.get(deserialized.name)
									{
										t.clone()
									} else {
										continue;
									}
								};

								if let Err(e) = topic
									.network_deserialize_update(
										deserialized.data,
									)
									.await
								{
									log!(
										Severity::Error,
										LOG_TAG,
										"Topic: Unable to deserialize update: {e}"
									);
									continue;
								};
							}
							NetworkStreamMessageType::Declare => {
								let dec =
									match Topic::network_deserialize_declare(
										deserialized.data,
									) {
										Ok(t) => Arc::new(t),
										Err(e) => {
											log!(
												Severity::Error,
												LOG_TAG,
												"Topic: Unable to deserialize declare: {e}"
											);
											continue;
										}
									};

								info!(
									LOG_TAG,
									"Got Network Declaration for `{}`",
									deserialized.name
								);

								this.lock()
									.await
									.network_topics
									.entry(deserialized.name.to_owned())
									.or_insert(dec);
							}
						}
					}
					Err(RecvError::Closed) => {
						log!(
							Severity::Error,
							LOG_TAG,
							"Topic Registry: RepServer RX closed."
						);
						break;
					}
					Err(RecvError::Lagged(n)) => {
						log!(
							Severity::Warning,
							LOG_TAG,
							"Topic Registry: RX Replicate lagged {n}"
						);
						continue;
					}
				}
			}
		});
	}

	fn watch_bootstrap(&self) {
		let this = self.clone();
		tokio::spawn(async move {
			let mut bootstrap =
				{ this.lock().await.rc_server.watch_bootstrap() };

			loop {
				let tx = match bootstrap.recv().await {
					Ok(v) => v,
					Err(RecvError::Closed) => {
						log!(
							Severity::Error,
							LOG_TAG,
							"Topic Registry: Bootstrap watcher closed."
						);
						return;
					}
					Err(RecvError::Lagged(n)) => {
						log!(
							Severity::Warning,
							LOG_TAG,
							"Topic Registry: Bootstrap watcher lagged {n}!"
						);
						continue;
					}
				};

				let lock = this.lock().await;
				for topic in lock.network_topics.values() {
					match topic.network_serialize_declare_msg() {
						Ok(msg) => _ = tx.send(msg),
						Err(e) => log!(
							Severity::Error,
							LOG_TAG,
							"Topic Registry: Unable to serialize declare for bootstrap! {e}"
						),
					}
					match topic.network_serialize_latest_update_msg().await {
						Ok(Some(msg)) => _ = tx.send(msg),
						Ok(None) => {}
						Err(e) => log!(
							Severity::Error,
							LOG_TAG,
							"Topic Registry: Unable to serialize latest update for bootstrap! {e}"
						),
					}
				}

				log!(
					Severity::Debug,
					LOG_TAG,
					"Topic Registry: Sent Bootstrap"
				);
			}
		});
	}
}

#[cfg(test)]
mod tests {
	use super::*;
	use crate::stream::schema::EnumU;

	#[tokio::test]
	async fn incoming_update_is_available_for_bootstrap() {
		let topic = Topic::new(
			"nile_operator_mode".into(),
			TopicOpenMode::ReadWriteMany,
			DefTypes::Enumeration(HashMap::from([
				(0, "SAFE".into()),
				(1, "CHECKOUT".into()),
			])),
		);
		let update_data =
			serde_json::value::to_raw_value(&EnumU { variant: Some(1) })
				.unwrap();
		let update =
			serde_json::value::to_raw_value(&TopicU::Value(TopicValueU {
				data: update_data,
				ts: SystemTime::UNIX_EPOCH + std::time::Duration::from_secs(1),
			}))
			.unwrap();
		let _: TopicValueU = serde_json::from_str(update.get()).unwrap();
		topic.network_deserialize_update(update).await.unwrap();

		let message = topic
			.network_serialize_latest_update_msg()
			.await
			.unwrap()
			.unwrap();
		let message: NetworkStreamMessageS =
			serde_json::from_str(&message).unwrap();
		assert_eq!(message.name, "nile_operator_mode");
		assert!(matches!(
			message.message_type,
			NetworkStreamMessageType::Update
		));

		let update: serde_json::Value =
			serde_json::from_str(message.data.get()).unwrap();
		assert_eq!(update["data"]["variant"], 1);
	}

	#[tokio::test]
	async fn group_updates_are_retained_with_the_declared_shape() {
		let topic = Topic::new(
			"group_topic".into(),
			TopicOpenMode::ReadWriteMany,
			DefTypes::Group(vec![
				("count".into(), DefTypes::U32),
				("label".into(), DefTypes::Message),
			]),
		);
		let replication = ReplicationServer::new();
		topic.replicate_network(&replication);
		let mut outgoing = replication.subscribe_incoming();
		let mut subscribers = topic.subscribe();
		let update = serde_json::value::to_raw_value(&serde_json::json!({
			"data": [{"int": 42}, {"str": "ready"}],
			"ts": "1000000000"
		}))
		.unwrap();
		topic.network_deserialize_update(update).await.unwrap();
		let delivered = subscribers.recv().await.unwrap();
		assert_eq!(
			delivered.get_data(),
			&ImplTypes::Group(vec![
				ImplTypes::U32(42),
				ImplTypes::Message("ready".into()),
			])
		);
		assert!(
			tokio::time::timeout(
				std::time::Duration::from_millis(20),
				outgoing.recv()
			)
			.await
			.is_err()
		);

		let message = topic
			.network_serialize_latest_update_msg()
			.await
			.unwrap()
			.unwrap();
		let message: NetworkStreamMessageS =
			serde_json::from_str(&message).unwrap();
		let update: serde_json::Value =
			serde_json::from_str(message.data.get()).unwrap();
		assert_eq!(
			update["data"],
			serde_json::json!([{"int": 42}, {"str": "ready"}])
		);
	}

	#[tokio::test]
	async fn adt_payloads_are_decoded_using_the_selected_variant_schema() {
		let topic = Topic::new(
			"commands".into(),
			TopicOpenMode::ReadWriteMany,
			DefTypes::Group(vec![
				("id".into(), DefTypes::Message),
				(
					"command".into(),
					DefTypes::ADT(HashMap::from([
						(0, ("Safe".into(), DefTypes::U32)),
						(
							1,
							(
								"Valve".into(),
								DefTypes::Enumeration(HashMap::from([
									(0, "Open".into()),
									(1, "Closed".into()),
								])),
							),
						),
						(
							2,
							(
								"Fire".into(),
								DefTypes::Group(vec![
									("burn_time_micros".into(), DefTypes::U64),
									(
										"ignition_offset_micros".into(),
										DefTypes::I64,
									),
								]),
							),
						),
					])),
				),
			]),
		);

		for (command, expected_payload) in [
			(
				serde_json::json!({"variant": 0, "value": {"int": 7}}),
				serde_json::json!({"variant": 0, "value": {"int": 7}}),
			),
			(
				serde_json::json!({"variant": 1, "value": {"variant": 0}}),
				serde_json::json!({"variant": 1, "value": {"variant": 0}}),
			),
			(
				serde_json::json!({"variant": 2, "value": [{"big": "100"}, {"big": "-5"}]}),
				serde_json::json!({"variant": 2, "value": [{"big": "100"}, {"big": "-5"}]}),
			),
		] {
			let update = serde_json::value::to_raw_value(&serde_json::json!({
				"data": [{"str": "command-id"}, command],
				"ts": "1000000000"
			}))
			.unwrap();
			topic.network_deserialize_update(update).await.unwrap();

			let message = topic
				.network_serialize_latest_update_msg()
				.await
				.unwrap()
				.unwrap();
			let message: NetworkStreamMessageS =
				serde_json::from_str(&message).unwrap();
			let update: serde_json::Value =
				serde_json::from_str(message.data.get()).unwrap();
			assert_eq!(update["data"][1], expected_payload);
		}
	}
}
