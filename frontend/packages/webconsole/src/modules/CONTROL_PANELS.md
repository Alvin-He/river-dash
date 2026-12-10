# Operator controls and event history

The operator dashboard includes a shared **Mode & Valve Control** module and
an **Operator event log**. In Live mode, control requests are published through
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

The **Stand simulator** module is available in Demo mode for controlling demo
responses and reports. See [the controller documentation](../controller/README.md)
for provider behavior and operating-mode rules.

## Operator event history

The event module displays requests, responses, stand reports, and system
messages. It supports filtering and searching, but its records exist only for
the current browser session. Persistent logging and replay require a backend
data source.

## Hardware integration

Frontend restrictions control which requests are offered to the operator. The
stand remains responsible for hardware interlocks and operational safeguards.

The modules are registered in
[`DashboardCanvas.tsx`](../components/DashboardCanvas/DashboardCanvas.tsx).
