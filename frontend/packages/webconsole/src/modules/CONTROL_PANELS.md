# Stand controls and communication history

The dashboard includes a **Mode & Valve Control** module and a
**Communication log**. Simulation uses the browser-local stand simulator;
live sessions display received reports and observed communication without
sending hardware commands. Viewer sessions cannot submit simulated commands.

## Mode and valve controls

In simulation, the control module displays simulated stand-reported modes and
valve states. The live module displays declaration-driven stand classifications
and valve reports without command inputs.
Available requests depend on the reported mode. Request acknowledgment does
not confirm that a valve moved or that a mode transition completed.

The simulated Fire action validates its timing inputs and records a request,
but does not execute a firing sequence or send a hardware command. SAFE mode
disables simulated manual valve requests; it does not imply that every valve
is closed.

See [the controller documentation](../controller/README.md) for the mock
request/response behavior and operating-mode rules.

## Communication history

The communication log displays the selected provider's newest 500 observed
entries, newest first. Filter by event type or severity, or search messages
and command IDs. Filtering does not alter the stored history. The module
uses the existing `events` layout slot, preserving saved positions.

| Event | Simulation | Live |
| --- | --- | --- |
| Request and response | Controller activity | Observed `nile_stand_command` and `nile_stand_command_response` updates |
| Stand report | Mock state report | Displayed in the stand state module, not logged on every telemetry sample |
| System | Simulator/controller messages | Changes in reported telemetry and command connectivity |
| Stand log | Not applicable | `nile_messages` (DBG, INF, WRN, ERR, CRT) |

Live responses show their status code and message, including replies whose
requests were not observed. Requests and replies share the same wire parsers
as pending-command tracking; a reply is not confirmation of physical state.
The log parser is shared with the status bar, which retains only the latest
ERR or CRT message. Unrecognized log headers remain visible as unclassified.

The displayed clock time is local receipt/recording time. NILE log entries
also retain their monotonic source timestamp and tag in the message body.
They are not converted to wall-clock dates. Each newly received sample is
recorded once; an unchanged cached sample does not create an entry. Distinct
received frames may describe the same command ID.

The provider records events even while the module is unmounted. Disconnects
preserve existing entries; reloads clear the history. The history contains
only messages observed by this browser and cannot recover missed frames or
read persistent backend logs. The backend's `command_log.rs` file is separate
from the replicated stream. The module never publishes commands or writes to
the stand.

## Hardware integration

A future hardware-connected implementation must validate commands and enforce
operating-mode restrictions at the stand/backend boundary. Disabling buttons
in the frontend does not provide authorization or operational safeguards.

The modules are registered in
[`DashboardCanvas.tsx`](../components/DashboardCanvas/DashboardCanvas.tsx).
