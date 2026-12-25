# P&ID module

`PIDModule.tsx` wraps the packaged `@de-nile/pid-viewer` in the shared
`ModuleFrame` and provides zoom-in, zoom-out, and fit controls. `DiagramPanel.tsx`
selects the diagram and viewer theme and adapts the viewer to the available
panel size.

`team-diagram.json` is the current sample diagram. Its telemetry bindings use
`demo.*` topic names and are explicitly demo data; it is not an authoritative
stand process schematic or live NILE topic map. Replace and validate those
bindings against an approved diagram and actual topic aliases before using
them to present operational data.

`diagramDataSource.ts` resolves and subscribes directly to each selected
provider topic, decodes River Dash values for the viewer, and reports
unavailable or invalid topic states. Topics must exist when the viewer
subscribes; later declarations are not discovered automatically. It marks
freshness as unconfirmed: a displayed value is not a sensor-health or
physical-state guarantee. `PIDModule.tsx` styles its toolbar with Tailwind
utilities; the viewer package is pinned as a local tarball dependency in the
webconsole package manifest.
