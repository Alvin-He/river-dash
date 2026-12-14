# Status bar

The status bar displays stand connectivity, commands awaiting a response, and
the latest error or critical log. The menu shares the 32 px horizontal bar.
Click the pending-command or log summary to expand command names, IDs, and the
full log message.

## Operator controls

- The bar docks at the top or bottom and defaults to the bottom. Placement
  persists in browser storage and is included in named and exported layout
  configurations. Older configurations without placement leave it unchanged.
- Shift+S toggles visibility. Shift+M opens the console menu even when the bar
  is hidden. Visibility resets on page reload and is not saved in layouts.
- The expanded details close on Escape or an outside click.

## Status meanings

| Display                          | Meaning                                                                                         |
| -------------------------------- | ----------------------------------------------------------------------------------------------- |
| Stand: Connected / Not Connected | Both clients last reported success, or at least one reported failure.                           |
| Stand: Unknown                   | The backend has not provided enough valid connection reports on this browser stream.            |
| Pending: count and names         | Requests observed without a terminal response; simulated requests are identified.               |
| None (simulation)                | No simulated requests are pending; live declarations are unavailable.                           |
| None observed                    | No pending requests have been observed in either source during this session.                    |
| Live updates unavailable         | Live declarations are absent or invalid; previously observed outstanding requests are retained. |
| No error/critical log received   | No qualifying log has been received during this browser session.                                |

The pending list reflects the selected provider. Live declaration availability is not a transport liveness check or proof of stand connectivity.
The warning tint indicates a reported disconnection. The error tint indicates
that an error or critical log has been received; it does not establish an
active alarm. A hidden bar cannot display critical alerts. A persistent alarm
surface is not yet implemented.

## Data sources

| Topic or interface                          | Schema / mode                     | Purpose                                                            |
| ------------------------------------------- | --------------------------------- | ------------------------------------------------------------------ |
| `nile_stand_stream_alive`                   | U32 / R                           | Last reported telemetry-client connection result                   |
| `nile_stand_command_alive`                  | U32 / R                           | Last reported command-client connection result                     |
| `nile_stand_command`                        | Group / RW                        | Live command requests                                              |
| `nile_stand_command_response`               | Group / R                         | Live command responses                                             |
| `nile_messages`                             | Message / RWM                     | Stand log strings                                                  |
| `UIController.subscribeToCommandActivity()` | Read-only controller subscription | Locally submitted live requests before an echo; uncertain outcomes |

The live sources use GDT's `get_remote_topic()` accessor, which provides named
remote samples without opening a writer. `get_remote_read_topics()` excludes writable topics. The pending source uses the shared topic subscription in both providers. The status and pending sources remain subscribed while the bar is hidden. Browser stream loss or replacement retires remote topics and leaves pending IDs in history with unavailable live updates; local demo data is unaffected.

### Stand connection contract

The backend publishes `nile_stand_stream_alive` in `nile_stand.rs` and
`nile_stand_command_alive` in `nile_commands.rs`. Each is a read-only U32 topic
with a wire update of `{"int":1}` for success or `{"int":0}` for failure.
The declaration itself is not a report. Other values are treated as unknown.

The combined indicator is connected only when both reports are 1. Either
explicit 0 means not connected; otherwise it is unknown. The details show
both reports separately. A lost browser stream invalidates both reports, and
cached samples cannot restore them. Simulator activity does not establish
real stand connectivity.

These topics currently publish only when the respective backend client
processes an address update, not periodically. No fixed freshness timeout is
applied. The indicator represents the last reported connection result, not a
continuous health check. The backend bootstrap includes retained values when present. A new or reconnected console remains unknown until it receives compatible declarations and samples.
The backend does not yet publish all runtime disconnects. A complete liveness
contract requires initial/replayed state and updates on actual connection loss.

### Pending commands

`data/commands/pendingCommandTracker.ts` tracks requests from the shared GDT command and
response topics by unique command ID. It handles remote live samples and local
Demo topics, so the status bar does not receive a separate simulator pending
source. Live operators also see locally submitted, unacknowledged requests
before the backend echoes them; matching IDs are deduplicated. Failed local
sends leave the list, and an interrupted request without a response is marked
uncertain. The wire Group payloads defined by `backend/src/intake/nile_commands.rs` are:

```json
[{ "str": "id" }, { "variant": 0, "value": { "int": 0 } }]
```

```json
[{ "str": "id" }, { "int": 200 }, { "str": "Success" }]
```

A valid request adds an ID; a matching terminal response (HTTP-style status
200–599) removes it. Informational or malformed replies do not resolve a
request. Completed IDs are retained to suppress duplicate echoes and requests
observed after their responses. Live IDs use a random session prefix to avoid collisions across consoles. Neither
elapsed time nor connection changes clear outstanding requests.

The list is session-scoped. GDT exposes current samples, not a durable
request history or authoritative pending queue. Events before page load or
during disconnects may be missed. Complete cross-console tracking would require
a backend queue snapshot or event replay.

Command and action labels use received declaration names, not fixed numeric
discriminants. Missing or ambiguous declarations use a generic label. The
current backend declaration assigns distinct discriminants to the pressure valves. A replicated request is not proof that the stand received or executed it. Retained request and response samples may be replayed during bootstrap; this is not a complete command history. Backend command delivery and authorization are outside this read-only component.

The Demo simulator panel still owns its manual accept/reject queue. The status
bar observes its request and response updates through the same GDT topics used
by live. Ordinary operator mode changes apply locally. SAFE also issues a
command and awaits a response. Accepted and rejected responses end response-pending status. A
separate state report may still be outstanding; that report is not a command
response. Unrelated state reports cannot clear a request, and failed sends are
removed by the controller.

### Error and critical logs

`backend/src/intake/nile_stand.rs` publishes stand messages to `nile_messages` with a `str` payload.
The backend log target also forwards backend error and critical messages to this topic.
Entries use this format:

```text
          123456µs [ERR] <Stand> Sensor read failed
          123457µs [CRT] <Stand> Communication failure
```

`data/commands/nileMessages.ts` parses the header severity, monotonic source timestamp, tag,
and body. Only ERR and CRT headers qualify; markers in the body do not affect
severity. `data/status/statusSource.ts` retains the last qualifying message in arrival
order, since source clocks can restart. Routine logs never clear it. The source
timestamp is not a wall-clock date. Backend warnings and informational logs are
not sent to the status topic. The updated `command_log.rs` writes command and
reply records to a separate file; it is not a GDT log publisher.

## Validation

From `frontend/`, with platform-appropriate dependencies installed:

```sh
npm run build -w @river-dash/global-data-source
npm run build -w @river-dash/webconsole
npm run test:data -w @river-dash/webconsole
npm run test:ui -w @river-dash/webconsole -- status-bar.spec.ts
```

Rebuild the GDT package after changes to its exported API. Tests cover log
parsing, connection-report aggregation and invalidation, pending request correlation, duplicate and
out-of-order events, mock responses and state reports, and bar/menu behavior.
Use an isolated simulator or telemetry fixture for integration tests; no
hardware commands are required.
