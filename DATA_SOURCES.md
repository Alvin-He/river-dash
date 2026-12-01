# Dashboard data inputs

## Purpose

The Telemetry Overview and Time Series Graphs display the same readings from a
shared, read-only data source. Neither module generates synthetic data, opens
network connections or depends on the Global Data Table (GDT) implementation.
The dashboard currently uses the same eight synthetic numeric channels as before.
This change does **not** connect the dashboard to a physical stand.

```text
App.tsx / data/dashboardDataSource.ts (choose provider)
                     |
              DashboardDataSource
                     |
         DashboardCanvas (one subscription)
                     |
              immutable snapshot
               /              \
  toTelemetryReadings       toGraphSeries
             |                    |
  Telemetry Overview        Time Series Graph(s)
```

All source files below are relative to
`frontend/packages/webconsole/src/`.

| File | Responsibility |
| --- | --- |
| `data/types.ts` | Source, channel, timestamp and snapshot contracts. |
| `data/dashboardDataSource.ts` | Application's provider selection. |
| `data/demoDataSource.ts` | Synthetic readings, bounded history and subscription lifecycle. |
| `data/useDataSnapshot.ts` | React subscription and cleanup via `useSyncExternalStore`. |
| `data/originLabel.ts` | Consistent, neutral source labels. |
| `modules/telemetry/toTelemetryReadings.ts` | Convert current values into table rows. |
| `modules/time-series-graph/toGraphSeries.ts` | Convert numeric histories into graph series and assign default styles. |
| `components/DashboardCanvas/DashboardCanvas.tsx` | Inject the projected data into every module instance. |

## Provider contract

Implement `DashboardDataSource` from `data/types.ts`. It has only two methods:

- `getSnapshot()` returns the current `DataSnapshot`, including an explicit
  `origin` (`demo`, `live`, or `replay`) and a list of channels.
- `subscribe(onChange)` registers a notification callback and returns an
  idempotent unsubscribe function. The callback signals that the snapshot has
  changed; it does not carry a separate copy of the data.

Return the **same snapshot object** until data changes. On an update, create a
new snapshot and replace any changed arrays/objects before notifying listeners.
Do not mutate a previously published snapshot. `getSnapshot()` must work
before any subscription and should not perform network I/O. Start and stop
resources as needed; cleanup must tolerate React Strict Mode's subscribe /
unsubscribe cycles.

Each channel has a stable, unique `id` and a `unit` (empty string when no unit
is applicable). These IDs are used in existing graph and telemetry settings,
so do not change or reuse them for unrelated measurements. Numeric channels
contain finite samples ordered by source timestamp (oldest first). Use
milliseconds since the Unix epoch, not the time a component happens to render.
Providers are responsible for mapping/validating timestamps, numbers and
units, including handling out-of-order input, deduplication and bounding history.
Text and boolean channels hold their most recent sample or `null`.

A numeric channel with `available: false` has no current reading; retained
history can still be plotted, but the table shows `—`. An empty history also
shows `—`. Numeric zero, boolean false and text values are valid readings.
The graph uses numeric channels only, including a declared numeric channel
whose history is still empty. The graph and table share channel IDs, so
telemetry-to-graph drag/drop no longer requires a hardcoded demo allowlist.

This source boundary assumes providers have already validated external input;
it is not a wire-protocol parser or a data-authentication mechanism. The table
uses one decimal place for the demo only; real/replay numbers retain their
normal string representation. AGE is `—` until an agreed source freshness
policy exists. Headers show **Demo**, **Stream**, or **Replay**, never a green
live-status claim based solely on the existence of a stream. On loss of data,
a real provider should mark affected channels unavailable, not substitute demo
measurements. Historical points do not assert current availability.

## Example: inject a different provider

The example is deliberately a static replay fixture, not a live stand adapter.
It can replace the export in `data/dashboardDataSource.ts` while testing:

```ts
import type { DashboardDataSource, DataSnapshot } from "./types";

const snapshot: DataSnapshot = {
  origin: "replay",
  channels: [
    {
      id: "example_pressure",
      kind: "number",
      unit: "psi",
      available: true,
      samples: [{ timestamp: 1800000000000, value: 125.5 }],
    },
    {
      id: "example_state",
      kind: "text",
      unit: "",
      sample: { timestamp: 1800000000000, value: "recorded" },
    },
  ],
};

export const dashboardDataSource: DashboardDataSource = {
  getSnapshot: () => snapshot,
  subscribe: () => () => {}, // Static fixture has no future updates.
};
```

An updating provider would replace its snapshot and call its subscribers after
receiving validated samples. The app passes the chosen provider as a prop to
`DashboardCanvas`; adding a provider does not require changing graph or telemetry
components. There is no runtime provider picker in this patch.

## GDT / live integration follow-up

The existing GDT is still the intended shared transport/registry for real
River Dash data. Its documentation describes listening for topic initialization,
opening initialized topics in `Read` mode and subscribing to update events.
A read-only GDT adapter can implement this contract without coupling either UI
module to GDT. Before wiring it up, agree on:

- Allowed telemetry topics and stable channel IDs (including nested field paths).
- Actual numeric types, scaling, units and timestamp/clock conversion.
- Which declarations and updates indicate availability, disconnect and freshness.
- Viewer/operator authorization for the telemetry transport, separate from
  the local controller's simulated command/report topics.
- Retention, replay and display notification cadence. Preserve raw sampling
  timestamps; batch/coalesce display notifications where needed. The canvas
  currently renders on each published snapshot, which is appropriate for the
  demo's 1 Hz cadence but has not been profiled at live sampling rates.

No mock controller, GDT transport, hardware command, auth or backend files are
changed by this patch. Logging and replay playback are not implemented here.

## Behavior and migration

- Existing demo names, units, default trace styles, 1 Hz sampling and up to
  3,601 samples (one hour) per channel are retained. One provider owns the
  timer/history, regardless of the number of open panels.
- The subscription follows the dashboard lifetime, not individual panels.
  Removing/hiding panels does not interrupt the shared feed. On dashboard
  unmount the last subscription stops the timer; the demo retains its last
  bounded history until the next subscription. There is no backfill of samples
  during the unsubscribed period.
- Saved layout and graph/telemetry settings formats and storage keys are
  unchanged. A channel disappearing from a source does not erase its settings.
- The previous internal `TelemetryStream` and `GraphDataStream` props and
  `demoTelemetryStream.ts` / `demoGraphStream.ts` are removed intentionally.
  Existing external callers, if any, must pass projected `readings` or `series`
  and `origin` to the UI modules, or inject a `DashboardDataSource` into the
  canvas. Only the canvas used the old streams in the supplied snapshot.

## Testing

From `frontend/`, after installing dependencies appropriate to your OS:

```sh
npm run test:data -w @river-dash/webconsole
npx tsc -p packages/webconsole/tsconfig.app.json --noEmit
npm run lint -w @river-dash/webconsole
```

The data suite covers sample consistency, timestamps, non-numeric values,
missing/empty channels, provenance, bounded history and subscriber cleanup,
plus the existing graph and telemetry unit tests. For browser verification:

1. Open the dashboard; both panel headers should say **Demo**.
2. Add multiple graph and telemetry panels and drag the same numeric channel
   onto each graph. Their newest values/timestamps should agree; the demo table
   rounds to one decimal place.
3. Hide/re-show rows, pause/resume or pan/zoom a graph, and save/load a named
   layout. Verify these actions do not alter other panels' underlying data.
4. Remove every graph and telemetry panel, wait a few seconds and add them
   again. The shared demo feed should have continued while the dashboard was
   mounted. Test sign-out/unmount and return as well.
5. Try the static replay fixture above: headers should show **Replay**, only
   the numeric row should be draggable, and no demo channel should appear.
   An empty fixture should show no channels, not a synthetic fallback.
