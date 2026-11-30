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

use nile_common::{comms::stream::client::StreamClient, log::Severity};
use nile_common::log;

/// So we can let through if on localhost
use std::net::SocketAddr;

use axum::http::{HeaderValue, Method, header};
/// Cookie use
use tower_http::cors::CorsLayer;

mod intake;
mod sql;
mod stream;
mod topics;

/// default listen addr
pub const BACKEND_DEFAULT_ADDR: &'static str = "127.0.0.1:9090";
/// default number of slots per channel
pub const BROADCAST_CHANNEL_SIZE: usize = 1028;


// Log setup as seen in nile_common::log
pub const LOG_TAG: &'static str = "Backend";
static FILE_TARGET: log::FileTarget<&str> = log::FileTarget::new(|| "tmp/log.log");

static TERM_TARGET: log::TargetFilter<log::TerminalTarget> =
    log::TargetFilter::new(log::Severity::Info, log::TerminalTarget);

static TARGET: log::CompoundTarget<'_> = log::compile(
    &FILE_TARGET as &dyn log::Target,
    &TERM_TARGET as &dyn log::Target,
);


// Connects to database and opens port for frontend connection
#[tokio::main]
async fn main() {

	// TODO: Find permanent space where logs will live
	if let Err(e) = std::fs::create_dir_all("tmp") {
        eprintln!("Failed to create tmp directory: {e}");
        std::process::exit(1);
    }

    // Set up logging, other operations will be able to see
    log::set_global_target(&TARGET);
    nile_common::info!(LOG_TAG, "Backend starting");

    let pool = match sql::connect().await {
        Ok(pool) => pool,
        Err(e) => {
            nile_common::critical!(LOG_TAG, "Database connection failed: {}", e);
            std::process::exit(1);
        }
    };
    nile_common::info!(LOG_TAG, "Database connected");

	let replication_server = stream::replication::ReplicationServer::new();
	let topic_register = topics::TopicRegistry::new(&replication_server);

	// Local API startup must not depend on the availability of a stand.
	// The stand has a separate, explicitly configured telemetry address.
	if let Ok(addr) = std::env::var("RIVER_DASH_STAND_ADDR") {
		match StreamClient::connect(addr.as_str()) {
			Ok(client) => intake::nile_stand::NileClient::new(client, topic_register.clone()).run_green_thread(),
			Err(e) => nile_common::warning!(LOG_TAG, "NILE stand unavailable: {e}"),
		}
	} else {
		nile_common::info!(LOG_TAG, "Stand intake disabled (RIVER_DASH_STAND_ADDR not set)");
	}

	// Local API startup w/o depending on NILE command server.
	let nile_commands;

	if let Ok(addr) = std::env::var("RIVER_DASH_COMMAND_ADDR") {
		match nile_common::comms::commands::client::CommandClient::connect(
			addr.as_str(),
		) {
			Ok(client) => {
				nile_commands = intake::nile_commands::NileController::new(
					client,
					topic_register.clone(),
				).await;

				nile_commands.spawn_cmd_handler();

				nile_common::info!(LOG_TAG, "NILE command client initialized");
			}
			Err(e) => {
				nile_common::warning!(
					LOG_TAG,
					"NILE command server unavailable: {e}"
				);
			}
		}
	} else {
		nile_common::info!(
			LOG_TAG,
			"Stand commands disabled (RIVER_DASH_COMMAND_ADDR not set)"
		);
	}

	let database = sql::Database::new(pool);
	database.spawn_session_cleanup();

	// CORS layer
	let cors = CorsLayer::new()
		.allow_origin("http://127.0.0.1:5173".parse::<HeaderValue>().unwrap()) // your frontend's exact origin
		.allow_methods([Method::GET, Method::POST, Method::DELETE])
		.allow_headers([header::CONTENT_TYPE, header::AUTHORIZATION])
		.allow_credentials(true);

	/// Inner routes after authentication
	let protected = Router::new()
		.route(
			"/configs",
			get(sql::Database::get_configs).post(sql::Database::post_config),
		)
		.route(
			"/configs/{name}",
			get(sql::Database::get_config).delete(sql::Database::delete_config),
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
		// Direct stream is restricted to local browser origins. This is not
		// a substitute for authentication on a publicly exposed stream.
		.route("/stream/ws", get(move |headers: HeaderMap, ws: WebSocketUpgrade| {
			let server = replication_server.clone();
			async move {
				if !matches!(headers.get(header::ORIGIN).and_then(|h| h.to_str().ok()),
					Some("http://127.0.0.1:5173" | "http://localhost:5173" |
					     "http://127.0.0.1:4173" | "http://localhost:4173")) {
					return Err(StatusCode::FORBIDDEN);
				}
				Ok(stream::StreamProcessor::new(&server).ws_handler(ws).await)
			}
		}))
		.merge(protected)
		.layer(cors)
		.with_state(database);

	// Listen for a client
	let listener = tokio::net::TcpListener::bind(BACKEND_DEFAULT_ADDR)
		.await
		.unwrap();
	log!(
		Severity::Info,
		LOG_TAG,
		"Listening on http://{BACKEND_DEFAULT_ADDR}"
	);

	// Serve AND see client's address
	axum::serve(
		listener,
		app.into_make_service_with_connect_info::<SocketAddr>(),
	)
	.await
	.unwrap();
}
