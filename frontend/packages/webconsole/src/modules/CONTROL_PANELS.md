# Operator controls and event history

The dashboard includes **Mode & valve control**, a **Stand simulator** panel,
and an **Operator event log**. In Live mode, control requests are published through
GDT to the backend. In Demo mode, the stand simulator handles them locally.
Viewer sessions do not have access to operator controls.

## Mode and valve controls

The control module displays the reported mode and valve states. Available
requests depend on the reported mode and frontend transition rules. A command
response confirms acceptance; the reported state changes only when a matching
stand report arrives.

Fire timing inputs are validated before a request is sent. Command acceptance
does not confirm physical execution. SAFE mode must not be described as closing
every valve.

The **Stand simulator** module is available only to operators in Demo mode.
In Live mode or viewer access, the catalog entry displays an explanatory
placeholder. See [the controller documentation](../controller/README.md)
for provider behavior and operating-mode rules.

## Operator event history

The event module displays request, response, report, system, and log events.
It supports event-kind and severity filters plus message/ID search, but records
exist only in bounded browser memory for the current session. Persistent
logging and replay require a backend data source.

## Hardware integration

Frontend restrictions control which requests are offered to the operator. The
stand remains responsible for hardware interlocks and operational safeguards.

The modules are registered in
[`DashboardCanvas.tsx`](../components/DashboardCanvas/DashboardCanvas.tsx).
