# Operator event log

`OperatorEventsModule.tsx` subscribes to the shared `OperatorEventReader` and
shows the current in-memory request, response, report, system, and log events.
The view filters by event kind and severity and searches message text and
command IDs. Filtering affects only the displayed list; it does not mutate the
shared event log.

The event log is bounded and session-only. Reloading or closing the browser
does not provide durable history or replay. The module receives its reader
from the selected stand provider and is available in both live and demo
operator dashboards; it does not issue commands.

`OperatorEventsModule.module.css` owns list, severity, and filter styling. See
[`../../controller/README.md`](../../controller/README.md) for the log source
and [`../CONTROL_PANELS.md`](../CONTROL_PANELS.md) for the operational context.
