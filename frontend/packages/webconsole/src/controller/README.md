# Mode and valve controls

This directory implements stand provider selection, read-only live stand reports,
and the browser-only simulator used by the Mode & Valve Control and Communication Log
modules. It does not send `nile-common::Control` commands or verify
physical valve positions. All reports produced by `MockStand` are simulated.

The live report bindings follow the existing NILE stand and common protocol.
The protocol mappings and known gaps are described below.

## Structure

| Component             | Responsibility                                                             |
| --------------------- | -------------------------------------------------------------------------- |
| `topics.ts`           | Typed **browser-only** topic names and payloads.                           |
| `valves.ts`           | Seven simulated valve handles and descriptive groups.           |
| `modeRules.ts`        | Pure, advisory mode transition checks and manual valve permissions.        |
| `fireTiming.ts`       | Field definitions and input validation for simulated Fire requests.        |
| `UIController.ts`     | Frontend API for reports, requests, lifecycle status, and event recording. |
| `MockTopicStore.ts`   | In-memory topic snapshots and publish/subscribe.                           |
| `MockStand.ts`        | Queued request evaluation and simulated response/report generation.        |
| `OperatorEventLog.ts` | Bounded session history; consumers use `OperatorEventReader`. |
| `demoController.ts`   | Factory for an isolated simulator, controller, topic store, and event log. |
| `standProvider.ts`    | Page-scoped selection of simulation or read-only live data and status.     |
| `liveStandController.ts` | Declaration-driven, read-only stand reports; no command methods. |
| `nileStandReports.ts` | NILE stream topic bindings and known ambiguous field labels. |
| `useStandMode.ts`     | React subscription wrapper for reported mode changes.                      |

Simulation modules consume the `UIController` interface rather than reading or
writing topics directly. The live report panel consumes `LiveStandController`. The mock simulator is the only consumer that generates
stand-like responses to these request topics.

## Stand provider selection

The dashboard constructs one provider per page load. The default URL selects
live monitoring. Use the console menu to switch to demo mode (`?telemetrySource=demo`)
or back to live monitoring. The switch reloads the page, preserving saved layout
preferences but starting a new session. Local operator pages open the read-only
stream by default; demo pages and `?experimentalStream=0` do not open a socket.

The simulation provider owns the mock controller, simulator, event history and
demo telemetry. The live provider exposes remote telemetry, connection/log
reports, observed pending commands and a read-only stand controller. The
mode/valve panel displays backend reports without command inputs; the simulator
is unavailable in live sessions. Both providers expose a communication log;
the live provider records observed requests, responses, stand messages and
connection-report changes through `data/communicationLogSource.ts`. The status
bar and communication log read the selected provider only. The P&ID shows
its unbound sample diagram in both sessions. In live sessions, configured diagram
bindings resolve channel IDs through the same telemetry provider. Equipment
mappings require independent verification.

Selection is independent of authentication and does not grant stand access.
A live session never falls back to simulation when the stream is unavailable.
Switching sources requires a reload, which discards session-local command
history and pending observations. See the [communication log specification](../modules/CONTROL_PANELS.md#communication-history). Live command transmission is not implemented.

## Live stand reports

`LiveStandController` accepts topic bindings separately from the report reader.
It derives the valve list and labels from a read-only `Record` declaration and
resolves enum discriminants through each field's declared variants. It does not
use the mock valve list, command discriminants, or a fixed equipment count.
Only received samples count as reports; missing samples display **Unavailable**.
The explicit enum label `Unknown` is distinct from a missing sample.

The bindings in `nileStandReports.ts` match NILE Stand 2.3.0 and
River Dash backend sources:

| Topic | Source | Report |
| --- | --- | --- |
| `Valve States` | `nile-stand/src/pneumatics.rs` | Record of valve-state enums (`-1` Closed, `0` Unknown, `1` Open in this version) |
| `System State Class` | `nile-stand/src/safety/classification.rs` | Enum of stand classifications, not console operating modes |
| `nile_stand_stream_alive` | `backend/src/intake/nile_stand.rs` | U32 stream connection report |

The current stand declares five valve fields. `Fuel Backpressure Valve` and
`Fuel Run Valve` each occur twice. The third and fourth values actually describe
oxidizer backpressure and run; the fifth field is named `Fuel Fill Valve` but
contains oxidizer fill. Duplicate labels and the known mislabeled fill field
are shown as **Ambiguous report** instead of assigning a state to the wrong
valve. The vent valves are not included in this record. The separate backend
`Valve_*` topics and command variants are not used as stand telemetry.
The state values are derived from the stand's D-sub controller state and do not
establish independently measured physical valve positions.

The stand classification is shown using its declared label (including the
publisher's spelling). `nile-stand` with the `sim` feature publishes spoofed
sensor data, not these valve/classification reports. The browser simulator
remains independent of the NILE simulation feature.

Older samples cannot replace newer reports within the same declaration. A
stand stream disconnect or missing connection report invalidates samples; a
subsequent connection report alone does not restore cached values. A browser
transport disconnect clears the live declarations. The backend does not provide
a stand-session identifier, so delayed frames after a stand reconnect cannot be
unambiguously attributed to a session.

There is no four-mode operating-state declaration in NILE Stand 2.3.0.
The read-only panel does not infer modes, commands or physical valve positions.
The experimental stream remains read-only.

## Mode policy

The current rules implement the NILE console specification's **UI policy**, not
stand-side safety interlocks. All valve conditions refer to the latest mock
report; an absent/`UNKNOWN` value never satisfies a required condition.

| Mode                  | Entry conditions                                                                        | Exit conditions         | Manual valves                        |
| --------------------- | --------------------------------------------------------------------------------------- | ----------------------- | ------------------------------------ |
| `SAFE`                | Bypasses ordinary pre-/postconditions                                                   | None specified          | None                                 |
| `CHECKOUT`            | None specified                                                                          | None specified          | All seven                            |
| `OX_FILL`             | All seven CLOSED                                                                        | All seven CLOSED        | Oxidizer fill (`OF`) and vent (`OV`) |
| `PRESSURIZATION_FIRE` | Pressure (`OP`, `FP`), run (`OR`, `FR`) and fill (`OF`) CLOSED; vents (`OV`, `FV`) OPEN | Run (`OR`, `FR`) CLOSED | `OP`, `OV`, `FP`, `FV`               |

`evaluateModeTransition()` checks the current mode's exit conditions and the
requested mode's entry conditions against one reported snapshot. It **does not**
move valves to meet those conditions. Direct `OX_FILL` →
`PRESSURIZATION_FIRE` is therefore unavailable: the former requires closed
vents on exit, while the latter requires open vents on entry. No transition
sequencing is defined here.

`canRequestValve()` centralizes manual permissions for both the UI and mock
simulator. A reported SAFE mode prevents individual mock valve requests, but
**SAFE does not mean all valves are closed**. In NILE hardware, safing is a
separate predefined control action with valve-dependent behavior.

## Request and report lifecycle

1. The operator requests a mock mode/valve action through `UIController`.
   The controller assigns a unique `demo-*` request ID and records `REQUEST`.
2. `MockStand` queues the request and rechecks the current mock policy when
   evaluating it. The simulator publishes a separate `RESPONSE` (accepted or
   rejected). Acceptance does not change reported state.
3. For accepted mode/valve requests, `MockStand` can publish a later simulated
   `REPORT`. Only the report changes the mode or valve display.
4. `UIController` retains the latest 100 request outcomes. A later matching
   topic report may mark one accepted request `REPORTED`, but this correlation
   is informational: reports do not contain a request ID or establish causality.

Automatic simulation is enabled at application startup. The mock simulator UI
can disable automatic processing to exercise delayed reports and explicit
rejection. SAFE is prioritized within the simulator and cancels superseded
work in automatic mode. These are **simulation behaviors**, not guarantees
about command scheduling or safety in the actual stand.

An accepted mock Fire request has no follow-on state topic. It is displayed as
acknowledged, never as proof of a firing event. The UI exposes the three Rust
`Control::Fire` timing fields in microseconds, but publishes only to the
browser-only `stand/fire/request/mock` topic.

## Operational limits

- `nile-common` defines `Safe`, `OpenValve`, `CloseValve`, and `Fire`, **not** a
  `SetMode` command. No physical mode changes are initiated by this UI.
- `nile-console` demonstrates a stream client and TCP command client; River
  Dash does not reuse its transport or copy its startup example commands.
- The stand's available valve reports are inferred from controller outputs and
  do not provide independent confirmation of physical positions. Missing
  reports are shown as `UNKNOWN`.
- The event log is limited to 500 entries in browser memory. It is not a
  persistent stand log and does not implement replay.
- There is no live connection health, timeout handling, authentication,
  authoritative mode enforcement, or hardware command correlation in this
  mock subsystem.

Any future hardware integration requires a reviewed, separate backend adapter
and stand-side authorization. Never forward these mock topics directly to a
live stand or equate a simulated acknowledgment with `CommandResponseKind::Success`.

## Automated tests

The controller's Vitest unit/system tests, separate Playwright browser/UI tests,
commands, and the documented TDD regression are described in the repository's
[`TESTING.md`](../../../../../TESTING.md). Tests use a local simulator or in-memory backend-format frames; none sends
hardware commands.
