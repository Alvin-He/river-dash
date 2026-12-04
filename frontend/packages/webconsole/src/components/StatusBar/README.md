# Status bar

The status bar displays stand connectivity, commands awaiting a response, and
the latest error or critical log. The menu shares the 32 px horizontal bar.
Click the pending-command or log summary to expand command names, IDs, and the
full log message.

## Operator controls

- The bar docks at the top or bottom and defaults to the bottom.
- Shift+S toggles visibility. Shift+M opens the console menu even when the bar
  is hidden. Docking and visibility reset on page reload.
- The expanded details close on Escape or an outside click.

## Status meanings

| Display | Meaning |
| --- | --- |
| Stand: Y / N | A current backend report confirms connection / disconnection. |
| Stand: Unknown | A valid, current connection report is unavailable. |
| Pending: count and names | Requests observed without a terminal response; simulated requests are identified. |
| None (simulation) | No simulated requests are pending; live declarations are unavailable. |
| None observed | No pending requests have been observed in either source during this session. |
| Live updates unavailable | Live declarations are absent or invalid; previously observed outstanding requests are retained. |
| No error/critical log received | No qualifying log has been received during this browser session. |

The expanded view separates simulation and live command IDs. Live declaration
availability is not a transport liveness check or proof of stand connectivity.
The warning tint indicates a reported disconnection. The error tint indicates
that an error or critical log has been received; it does not establish an
active alarm. A hidden bar cannot display critical alerts. A persistent alarm
surface is not yet implemented.

## Data sources

| Topic or interface | Schema / mode | Purpose |
| --- | --- | --- |
| `nile_stand_status` | Message / R (proposed) | Stand connection heartbeat |
| `nile_stand_command` | Group / RW | Live command requests |
| `nile_stand_command_response` | Group / R | Live command responses |
| `nile_messages` | Message / RWM | Stand log strings |
| `UIController.subscribeToCommandActivity()` | Controller subscription | Simulated command activity |

The live sources use GDT's `get_remote_topic()` accessor, which provides named
remote samples without opening a writer. The telemetry-only
`get_remote_read_topics()` excludes writable and RWM topics. Live observation
requires the existing experimental stream opt-in; it does not enable live
command sending or change transport authorization. The status and pending
sources subscribe for the lifetime of the page, independently of bar visibility.

### Stand connection contract

The backend publisher for `nile_stand_status` is not implemented. The proposed
read-only Message topic contains a `str` payload with JSON such as
`{"connected":false}`. The backend should publish authoritative stand
connectivity on changes and at least once per second. The frontend expires
reports five seconds after browser receipt. Both intervals are proposed
contract values, not verified stand timing requirements.

Only a boolean `connected` field is consumed. Browser WebSocket status,
telemetry freshness, and simulator activity do not establish stand connectivity.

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

The live list is session-scoped. GDT exposes current samples, not a durable
request history or authoritative pending queue. Events before page load or
during disconnects may be missed. Complete cross-console tracking would require
a backend queue snapshot or event replay.

**Known backend schema defect:** `nile_commands.rs` registers discriminant 2
for both pressure valves and omits discriminant 6 from the wire declaration.
Variant 2 is labeled ambiguous; variant 6 cannot be decoded against that
declaration. Correcting the backend schema is outside the status bar.

`data/mockPendingCommandSource.ts` projects the simulator controller's `SENT`
requests (mode, valve, and fire timing). Accepted and rejected responses end
response-pending status. A separate state report may still be outstanding;
that report is not a command response. Unrelated state reports cannot clear a
`SENT` request, and the controller removes failed sends. Simulation and live
IDs remain independent. The dashboard controller uses `MockTopicStore`; live
commands are observed, not sent by this component.

### Error and critical logs

`backend/src/intake/nile_stand.rs` publishes `nile_messages` with a `str` payload
in the following format:

```text
          123456µs [ERR] <Stand> Sensor read failed
          123457µs [CRT] <Stand> Communication failure
```

`statusModel.ts` parses the header severity, monotonic source timestamp, tag,
and body. Only ERR and CRT headers qualify; markers in the body do not affect
severity. `statusSource.ts` retains the last qualifying message in arrival
order, since source clocks can restart. Routine logs never clear it.
The source timestamp is not a wall-clock date. This topic relays stand logs,
not all River Dash backend errors; broader log forwarding is not implemented.

## Validation

From `frontend/`, with platform-appropriate dependencies installed:

```sh
npm run build -w @river-dash/global-data-source
npm run build -w @river-dash/webconsole
npm run test:data -w @river-dash/webconsole
npm run test:ui -w @river-dash/webconsole -- status-bar.spec.ts
```

Rebuild the GDT package after changes to its exported API. Tests cover log
parsing, connection-report expiry, pending request correlation, duplicate and
out-of-order events, mock responses and state reports, and bar/menu behavior.
Use an isolated simulator or telemetry fixture for integration tests; no
hardware commands are required.
