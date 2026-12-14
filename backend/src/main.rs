/*
	Structure guide
	1. Using tokio & axum for the web framework. This lets us set up routing
	2. Using Serde for converting to and from JSON. Lets us (de)serialize data
	3. sqlx lets us interface with our database file
*/

use axum::{
	Router,
	extract::ws::WebSocketUpgrade,
	http::{HeaderMap, StatusCode},
	middleware,
	routing::{get, post},
};

use nile_common::log;
use nile_common::log::Severity;

/// So we can let through if on localhost
use std::net::SocketAddr;

use axum::http::{HeaderValue, Method, header};
/// Cookie use
use tower_http::cors::CorsLayer;

mod intake;
mod run_dir;
mod sql;
mod stream;
mod topics;

/// default listen addr
pub const BACKEND_DEFAULT_ADDR: &'static str = "127.0.0.1:9090";
/// default number of slots per channel
pub const BROADCAST_CHANNEL_SIZE: usize = 1028;

// Log setup as seen in nile_common::log
pub const LOG_TAG: &'static str = "Backend";
static FILE_TARGET: log::FileTarget<std::path::PathBuf> =
	log::FileTarget::new(|| run_dir::RUN_DIR.join("backend.log"));

static TERM_TARGET: log::TargetFilter<log::TerminalTarget> =
	log::TargetFilter::new(log::Severity::Info, log::TerminalTarget);

static STATUS_LOG_TARGET: intake::status_log::StatusLogTarget =
	intake::status_log::StatusLogTarget;
static BASE_TARGET: log::CompoundTarget<'_> = log::compile(
	&FILE_TARGET as &dyn log::Target,
	&TERM_TARGET as &dyn log::Target,
);
static TARGET: log::CompoundTarget<'_> =
	BASE_TARGET.compile(&STATUS_LOG_TARGET);

/// Starts the backend services and serves the frontend API and stream routes.
#[tokio::main]
async fn main() {
	// Logs for this run live in the generated directory
	if let Err(e) = std::fs::create_dir_all(&*run_dir::RUN_DIR) {
		eprintln!("Failed to create run log directory: {e}");
		std::process::exit(1);
	}

	// Set up logging, other operations will be able to see
	log::set_global_target(&TARGET);
	nile_common::info!(LOG_TAG, "Backend starting");

	let pool = match sql::connect().await {
		Ok(pool) => pool,
		Err(e) => {
			nile_common::critical!(
				LOG_TAG,
				"Database connection failed: {}",
				e
			);
			std::process::exit(1);
		}
	};
	nile_common::info!(LOG_TAG, "Database connected");

	let replication_server = stream::replication::ReplicationServer::new();
	let topic_register = topics::TopicRegistry::new(&replication_server);

	let nile_stand =
		intake::nile_stand::NileClient::new(topic_register.clone());
	nile_stand.run_full_thread();

	let nile_commands =
		intake::nile_commands::NileController::new(topic_register.clone())
			.await;
	nile_commands.spawn_cmd_handler();

	let database = sql::Database::new(pool);
	database.spawn_session_cleanup();

	// CORS layer
	let cors = CorsLayer::new()
		.allow_origin(HeaderValue::from_static("http://127.0.0.1:5173")) // your frontend's exact origin
		.allow_methods([Method::GET, Method::POST, Method::DELETE])
		.allow_headers([header::CONTENT_TYPE, header::AUTHORIZATION])
		.allow_credentials(true);

	// Inner routes after authentication
	let protected = Router::new()
		.route(
			"/configs",
			get(sql::Database::get_configs).post(sql::Database::post_config),
		)
		.route(
			"/configs/{name}",
			get(sql::Database::get_config).delete(sql::Database::delete_config),
		)
		.route(
			"/stream/ws",
			get(move |headers: HeaderMap, ws: WebSocketUpgrade| {
				let server = replication_server.clone();
				async move {
					if !matches!(
						headers
							.get(header::ORIGIN)
							.and_then(|h| h.to_str().ok()),
						Some(
							"http://127.0.0.1:5173"
								| "http://localhost:5173"
								| "http://127.0.0.1:4173"
								| "http://localhost:4173"
						)
					) {
						return Err(StatusCode::FORBIDDEN);
					}
					Ok(stream::StreamProcessor::new(&server)
						.ws_handler(ws)
						.await)
				}
			}),
		)
		.route_layer(middleware::from_fn_with_state(
			database.clone(),
			sql::Database::require_auth,
		));

	// Showing callable routes
	let app = Router::new()
		.route("/", get(|| async { "Hello, World!" }))
		.route("/login", post(sql::Database::login))
		.route("/logout", post(sql::Database::logout))
		.route("/setup", post(sql::Database::setup))
		.merge(protected)
		.layer(cors)
		.with_state(database);

	// Listen for a client
	let listener =
		match tokio::net::TcpListener::bind(BACKEND_DEFAULT_ADDR).await {
			Ok(listener) => listener,
			Err(e) => {
				nile_common::critical!(
					LOG_TAG,
					"Failed to bind backend listener at {BACKEND_DEFAULT_ADDR}: {e}"
				);
				std::process::exit(1);
			}
		};
	log!(
		Severity::Info,
		LOG_TAG,
		"Listening on http://{BACKEND_DEFAULT_ADDR}"
	);

	// Serve AND see client's address
	if let Err(e) = axum::serve(
		listener,
		app.into_make_service_with_connect_info::<SocketAddr>(),
	)
	.await
	{
		nile_common::critical!(LOG_TAG, "Backend server failed: {e}");
		std::process::exit(1);
	}
}
