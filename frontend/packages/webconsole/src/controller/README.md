# Mode and valve controls

Mode controls use the same GDT-backed controller in live and demo providers.
Live requests use the backend's NILE topic schemas. Demo initializes those
schemas locally in GDT, then `GdtDemoStand` simulates responses and reports
without connecting to hardware. Simulated valve reports are not physical
feedback.

The external NILE repositories are reference sources, **not dependencies that
River Dash modifies**. See [NILE protocol compatibility](./NILE_PROTOCOL_COMPATIBILITY.md)
for the precise mapping and known gaps.

## Structure

| Component             | Responsibility                                                             |
| --------------------- | -------------------------------------------------------------------------- |
| `topics.ts`           | Typed UI-level request and report values.                                  |
| `valves.ts`           | NILE's seven two-character valve handles and descriptive groups.           |
| `modeRules.ts`        | Pure, advisory mode transition checks and manual valve permissions.        |
| `fireTiming.ts`       | Field definitions and input validation for simulated Fire requests.        |
| `UIController.ts`     | Frontend API for reports, requests, lifecycle status, and event recording. |
| `MockTopicStore.ts`   | In-memory topic snapshots used by controller unit tests.                   |
| `MockStand.ts`        | Legacy simulator used by isolated controller tests.                        |
| `GdtDemoStand.ts`     | Demo command simulation using the same named GDT topics as the backend.    |
| `gdtStandController.ts` | Maps the shared controls to live or local GDT topics.                    |
| `OperatorEventLog.ts` | Bounded, session-only records of requests, responses and reports.          |
| `useStandMode.ts`     | React subscription wrapper for reported mode changes.                      |

React modules consume the `UIController` interface. In demo mode, the simulator
reads backend-shaped command updates from GDT and writes response and valve
report updates back to GDT.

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

`canRequestValve()` centralizes manual permissions for both the UI and demo
simulator. A selected SAFE mode prevents individual valve requests, but
**SAFE does not mean all valves are closed**. In NILE hardware, safing is a
separate predefined control action with valve-dependent behavior.

## Request and report lifecycle

1. Operator mode selection updates the frontend-owned GDT mode topic directly;
   it has no command acknowledgement path.
2. Valve and Fire requests use the backend-shaped `nile_stand_command` topic.
   The demo simulator queues them and writes `nile_stand_command_response`.
3. An accepted valve command can publish a later simulated `Valve_*` report.
   Acceptance alone never changes the displayed valve state. The simulator's
   independent mode and valve report controls can inject or clear state.
4. `UIController` retains the latest 100 request outcomes. A later matching
   topic report may mark one accepted request `REPORTED`, but this correlation
   is informational: reports do not contain a request ID or establish causality.

Automatic simulation is enabled at application startup. The simulator panel can
disable automatic processing to exercise delayed reports and explicit
rejection. These are **simulation behaviors**, not guarantees about command
scheduling or safety in the actual stand.

An accepted demo Fire request has no follow-on state topic. It is displayed as
acknowledged, never as proof of a firing event. The UI exposes the three Rust
`Control::Fire` timing fields in microseconds; demo consumes the same GDT
command schema as live but never forwards it to hardware.

## Operational limits

- `nile-common` defines `Safe`, `OpenValve`, `CloseValve`, and `Fire`, **not** a
  `SetMode` command. Operator mode remains a frontend-owned GDT value.
- `nile-console` demonstrates a stream client and TCP command client; River
  Dash does not reuse its transport or copy its startup example commands.
- The stand's available valve reports are inferred from controller outputs and
  do not provide independent confirmation of physical positions. Missing
  reports are shown as `UNKNOWN`.
- The event log is limited to 500 entries in browser memory. It is not a
  persistent stand log and does not implement replay.
- Frontend mode restrictions are advisory; backend and stand-side checks remain
  authoritative for physical commands.

The demo simulator is isolated by selecting its transport before creating local
GDT topics. Never equate a simulated acknowledgment with a physical stand
response or report.

## Automated tests

The controller's Vitest unit/system tests, separate Playwright browser/UI tests,
commands, and the documented TDD regression are described in the repository's
[`TESTING.md`](../../../../../TESTING.md). All tests use a local simulator;
none sends hardware commands.
