# Demo stand simulator module

`DemoStandModule.tsx` exposes the local GDT-backed Demo simulator queue. Operators can
choose automatic processing or manually accept/reject pending Demo requests,
then publish simulated mode and valve reports. The controls also allow mode
and report state to be cleared or set for testing UI behavior.

The module receives the shared `UIController` and `DemoStandSimulator` from
`DashboardCanvas`. It is shown as a placeholder for live sessions and
live mode. Simulated responses and reports are local software state;
they do not contact the stand or confirm physical state.

The simulator form and queue use Tailwind utilities. Related behavior is
documented in [`mode-controls/README.md`](../mode-controls/README.md)
and the shared [controller guide](../../controller/README.md).
