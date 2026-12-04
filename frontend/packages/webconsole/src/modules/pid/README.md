# P&ID integration

The DE-Nile viewer renders the host-owned `team-diagram.json` using its existing
version 1 diagram schema. The bundled layout has ten components and nine pipes;
it is a sample layout, not a hardware-approved stand diagram. It contains no
live bindings. Simulation renders the same static layout without a telemetry
source.

## Data source

In live sessions, `DiagramPanel` uses the selected stand provider's
`DashboardDataSource`. `diagramDataSource.ts` resolves each binding's `topic`
against an exact dashboard channel ID. The viewer does not open GDT topics,
create another transport, or decode wire values. Telemetry, graphs and the
viewer share declaration decoding, accepted samples and disconnect handling.

Numeric channels supply their current numeric reading, never a historical graph
point when current data is unavailable. Enum channels supply the declared
variant label, not the numeric discriminant. Missing channels and missing
samples are unavailable. Ambiguous report labels are invalid for equipment
bindings. Available readings have unconfirmed freshness; no silence timer or
inferred update rate is used.

## Configure bindings

Edit `team-diagram.json` (or replace it with an approved diagram using the same
schema). Add `binding` to a component with its exact channel ID from the
telemetry table, expected `valueType`, and verified display rules. For example,
the following is a binding for a component whose pressure sensor has been
independently identified as the NILE configuration's fuel tank pressure:

```json
{
  "topic": "gdt/Fuel Tank Pressure (PSIG)",
  "valueType": "number"
}
```

This channel name appears in the default `nile-stand/src/stand_config.rs`;
actual sensor names depend on the deployed configuration. This example does
not establish which equipment in the sample diagram uses that sensor. Do not
infer units, precision or equipment associations from the layout's labels.
Use a confirmed `unit` and `precision` only when supported by the deployment.

A record or group field uses its full `gdt/<topic>/<field>` channel ID (see
[DATA_SOURCES.md](../../../../../../DATA_SOURCES.md#channel-mapping)). String
state bindings use the declared enum labels and explicit `states[].visualState`
mappings supported by the viewer. The current NILE 2.3.0 `Valve States` record
contains duplicate valve labels and a mislabeled fill valve. Those fields are
shown in raw telemetry with an ambiguity indicator but rejected for diagram
bindings. River Dash's command-side `Valve_*` placeholders are not measurements.

There is no verified mapping from the sample PT101/PT201 and PV101/PV201
identifiers to the deployed stand configuration. Leave these components unbound
until their actual identities are confirmed. Unbound symbols are neutral.

## Package and validation

The viewer is installed from the existing local `@de-nile/pid-viewer` tarball.
To update the package, build and pack it from DE-Nile's repository and update
the workspace dependency. It requires React and React DOM 19.x as specified in
its peer dependencies. The read-only host adapter needs no new package or network
connection.

Run `npm run test:data -w @river-dash/webconsole` from `frontend` for shared
telemetry and diagram adapter tests. Before using a configured live diagram,
verify its equipment identities, channel IDs, units, state labels, geometry and
subscription cleanup with recorded or isolated test data. Confirm the viewer
shows unavailable readings on a reported disconnect and recovers only with new
samples. Browser layout and live hardware semantics require separate validation.
