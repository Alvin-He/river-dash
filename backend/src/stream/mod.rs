pub mod replication;
pub mod schema;
use axum::{extract::WebSocketUpgrade, response::IntoResponse};
use nile_common::log;

use crate::{
	LOG_TAG,
	stream::{
		replication::{
			ReplicationNode, ReplicationServer, WebsocketReplicationNode,
		},
		schema::SCHEMA_PROTO,
	},
};

pub struct StreamProcessor {
	rc_server: ReplicationServer,
}

impl StreamProcessor {
	/// Creates a request-scoped processor backed by the shared replication server.
	pub fn new(rc_server: &ReplicationServer) -> StreamProcessor {
		StreamProcessor {
			rc_server: rc_server.clone(),
		}
	}

	/// Upgrades a request and starts protocol replication over the WebSocket.
	pub async fn ws_handler(self, ws: WebSocketUpgrade) -> impl IntoResponse {
		let rc_server = self.rc_server.clone();
		ws.protocols([SCHEMA_PROTO])
			.on_failed_upgrade(|e| {
				log!(
					log::Severity::Error,
					LOG_TAG,
					"WebSocket Failed to upgrade: {e}"
				);
			})
			.on_upgrade(async move |w| {
				log!(log::Severity::Info, LOG_TAG, "Got new WS Connection");
				WebsocketReplicationNode::new(w).replicate_to(&rc_server)
			})
	}
}
