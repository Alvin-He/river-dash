# Stand simulator module

`MockStandModule.tsx` exposes the local Demo simulator queue. Operators can
choose automatic processing or manually accept/reject pending mock requests,
then publish simulated mode and valve reports. The controls also allow mode
and report state to be cleared or set for testing UI behavior.

The module receives the shared `UIController` and `StandSimulator` from
`DashboardCanvas`. It is shown as a placeholder for live sessions and
read-only viewers. Simulated responses and reports are local software state;
they do not contact the stand or confirm physical state.

`MockStandModule.module.css` contains the simulator form and queue styling.
Related rules are in [`mode-controls/README.md`](../mode-controls/README.md)
and the shared [controller guide](../../controller/README.md).
