# Status bar

The status bar displays stand connectivity, commands awaiting a response, and
the latest error or critical log in live sessions. Simulation sessions identify
the simulated stand and display only its pending requests. The menu shares the 32 px horizontal bar.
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

| Display | Meaning |
| --- | --- |
| Stand: Connected / Not Connected | Both clients last reported success, or at least one reported failure. |
| Stand: Simulation | The selected provider is the browser simulator, not a stand connection report. |
| Stand: Unknown | The backend has not provided enough valid connection reports on this browser stream. |
| Pending: count and names | Requests from the selected provider without a terminal response. |
| None | No simulated requests are pending. |
| None observed | No pending live requests have been observed in this session. |
| Unavailable | Live command declarations are absent or invalid; no outstanding requests were observed. |
| Live updates unavailable | Live declarations are absent or invalid; previously observed outstanding requests are retained. |
| No error/critical log received | No qualifying log has been received during this browser session. |

The expanded view contains only the selected provider’s command IDs. Live declaration
availability resets on browser transport loss and requires new declarations.
It is not proof of stand connectivity or a complete pending queue.
The warning tint indicates a reported disconnection. The error tint indicates
that an error or critical log has been received; it does not establish an
active alarm. A hidden bar cannot display critical alerts. A persistent alarm
surface is not yet implemented.

## Data sources

| Topic or interface | Schema / mode | Purpose |
| --- | --- | --- |
| `nile_stand_stream_alive` | U32 / R | Last reported telemetry-client connection result |
| `nile_stand_command_alive` | U32 / R | Last reported command-client connection result |
| `nile_stand_command` | Group / RW | Live command requests |
| `nile_stand_command_response` | Group / R | Live command responses |
| `nile_messages` | Message / RWM | Stand log strings |
| `UIController.subscribeToCommandActivity()` | Controller subscription | Simulated command activity |

The live sources use GDT's `get_remote_topic()` accessor, which provides named
remote samples without opening a writer. The telemetry-only
`get_remote_read_topics()` excludes writable and RWM topics. Live observation uses the local read-only stream by default; demo mode does
not open it. This does not enable live command sending or change transport
authorization. The selected status and pending
sources subscribe for the lifetime of the page, independently of bar visibility.
`data/statusSource.ts` owns operational status; the bar and menu consume its
snapshot. Retained connection and address reports use the shared reader in
`data/standConnectionTopics.ts`, also used by the telemetry and stand report
adapters for connection validity.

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

The backend publishes an initial disconnected report and retains the most
recent connection result for bootstrap. Reports change on address connection
attempts and detected transport failures. Older queued reports do not override
newer bootstrap values. No fixed freshness timeout is applied: these are
last-reported connection states, not continuous health checks. The NILE
transport library may not expose an idle peer closure as an error, and the
command client has no independent idle health probe. The indicator cannot
establish continuous stand health.

### Pending commands

`data/pendingCommandTracker.ts` tracks live requests by unique command ID.
The wire Group payloads defined by `backend/src/intake/nile_commands.rs` are:

```json
[{"str":"id"},{"variant":0,"value":{"int":0}}]
```

```json
[{"str":"id"},{"int":200},{"str":"Success"}]
```

A valid request adds an ID; a matching terminal response (HTTP-style status
200–599) removes it. Informational or malformed replies do not resolve a
request. Completed IDs are retained to suppress duplicate echoes and requests
observed after their responses. IDs must be unique within a session. Neither
elapsed time nor connection changes clear outstanding requests.

On browser transport loss, the live list becomes unavailable and retains its
outstanding IDs. New declarations and matching responses restore observation;
missed replies are not assumed to be successful or failed.

The live list is session-scoped. GDT exposes current samples, not a durable
request history or authoritative pending queue. Events before page load or
during disconnects may be missed. Complete cross-console tracking would require
a backend queue snapshot or event replay.

Request labels use the declared ADT variant and its enum payload, not fixed
numeric mappings. Known River Dash valve names have human-readable labels.
Missing variant declarations produce a generic variant label. The legacy
pressure-valve declaration used discriminant 2 for both pressure commands;
that variant is marked ambiguous when one pressure declaration is missing.

The experimental browser stream is read-only. Its origin check is not an
operator authorization boundary; incoming browser data is not forwarded to
local topics. Command and address ingress require a separate authorized
transport path and strict declaration-based decoding. Live command observation
is not evidence of command delivery or physical state.

`data/mockPendingCommandSource.ts` projects the simulator controller's `SENT`
requests (mode, valve, and fire timing). Accepted and rejected responses end
response-pending status. A separate state report may still be outstanding;
that report is not a command response. Unrelated state reports cannot clear a
`SENT` request, and the controller removes failed sends. Simulation uses `MockTopicStore` and has no live log or connection report. Live
commands are observed, not sent by this component. See the
[stand provider documentation](../../controller/README.md#stand-provider-selection).

### Error and critical logs

`backend/src/intake/nile_stand.rs` publishes `nile_messages` with a `str` payload
in the following format:

```text
          123456µs [ERR] <Stand> Sensor read failed
          123457µs [CRT] <Stand> Communication failure
```

`data/nileMessages.ts` parses the header severity, monotonic source timestamp,
tag, and body for the status bar and communication log. Only ERR and CRT
headers qualify for the status bar; markers in the body do not affect severity. `data/statusSource.ts` retains the last qualifying message in arrival order, since source clocks can restart. Routine logs never clear it.
The source timestamp is not a wall-clock date. This topic relays stand logs,
not all River Dash backend errors. The backend's `command_log.rs` writes command
and reply records to a separate file; it is not a GDT log publisher. Broader
log forwarding is not implemented. The [communication log](../../modules/CONTROL_PANELS.md#communication-history) displays all received stand log severities and observed command traffic.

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
