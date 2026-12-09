# Dashboard data inputs

## Purpose

The Telemetry Overview and Time Series Graphs display the same readings from a
shared, read-only data source. Neither module generates synthetic data, opens
network connections or depends on the Global Data Table (GDT) implementation.
Demo is the default source (eight synthetic numeric channels). A read-only
GDT provider is available for isolated development and testing.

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
| `data/gdtDataSource.ts` | Read-only GDT adapter, bounded history and subscription lifecycle. |
| `data/gdtChannels.ts` | Flatten declared fields and decode accepted wire values. |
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
milliseconds on the source graph timeline, not the time a component happens
to render. Samples from GDT also carry original source nanoseconds and receipt
milliseconds. Providers are responsible for mapping/validating timestamps, numbers and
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
normal string representation. AGE is elapsed browser receipt time in seconds
(and `—` for no current sample or unknown receipt). It updates independently of
topic updates and has no alarm thresholds or age-based colors. Headers show
**Demo**, **Stream**, or **Replay**; Stream does not establish physical origin,
connectivity or sensor health. Explicitly unavailable channels show `—` and
retain numeric history. Silence retains last-known values and increasing age.
Historical points do not assert current availability.

## Example: inject a different provider

For local testing, replace the export in `data/dashboardDataSource.ts` with
a static replay fixture:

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
components. Source selection is configured at startup.

## Read-only GDT integration

### Enable the experimental provider

Run the usual local backend and frontend in separate terminals, using an isolated
simulation or recorded fixture only. The normal dashboard URL still selects Demo.
For the local experimental stream, use either of these URLs:

- `http://localhost:5173/?experimentalStream=1&telemetrySource=gdt&timestampClock=monotonic`
- `http://localhost:5173/?experimentalStream=1&telemetrySource=gdt&timestampClock=unix`

`telemetrySource=gdt` selects the provider; `experimentalStream=1` enables the
localhost-only GDT transport (port 9090). `timestampClock` specifies the
publisher clock convention (`monotonic` by default, or `unix`). It is metadata
only and does not affect plotted timestamps. Reload without the query parameters
to return to Demo. An empty or disconnected GDT source never falls back to Demo.

The experimental stream is restricted to local testing, not production or
viewer/tunnel access. The local-only guard is not an authorization mechanism.
Control modules use a separate mock controller even when Stream is selected.

### Input boundary

`GlobalDataTable.get_remote_read_topics()` exposes network-origin declarations
in `Read` mode only and their latest accepted wire sample, if any.
`REMOTE_TOPIC_CHANGED` signals changes to that catalog or successful updates.
Network decoding can mutate GDT's typed values, so the read-only API retains
the last accepted wire payload separately. A declaration
contains layout only; its placeholder values are never treated as measurements.
The adapter uses a two-method `RemoteTopicReader` port and has no write API.
Local mock topics and writable remote topics are excluded. This filter is an
input selection policy, not an authorization boundary.

GDT rejects timestamp-less or empty update envelopes as samples and accepts
enum/ADT discriminant zero. `get_variants()` exposes variant declarations
without selecting an active variant.

### Channel mapping

| GDT type | Dashboard representation |
| --- | --- |
| F32, F64, I16, I32, U16, U32 | Finite numeric readings and graph points |
| I64, U64 | Exact decimal text (no lossy JavaScript number conversion) |
| Message | Text |
| Enum | Declared variant name, including discriminant zero |
| Group, Record | Recursive field channels |
| ADT | Variant-name channel plus recursively declared variant fields; inactive/missing fields are unavailable |

Channel IDs are namespaced `gdt/<topic>/<field>`. Escape `~` as `~0` and `/` as
`~1` inside names. Duplicate sibling names get `~2<index>`; ADT discriminants
are encoded in `~4<discriminant>`, and `~3` denotes the active variant name.
These rules avoid collisions and keep IDs stable for unchanged declarations.
They also keep demo and GDT settings distinct. The existing graph and telemetry
settings limits (120/240 character IDs respectively) still apply; very long paths
can display but may not persist in saved settings. Reattach desired GDT channels
to graphs using drag and drop; demo channel selections are not auto-mapped.

No separate unit metadata is supplied by the current GDT protocol. Preserve
names, including unit text embedded in them, but leave the unit field blank.
Do not convert readings, assume calibration values or infer engineering units.

### Timestamp and freshness semantics

- `sourceTimestampNs`: the exact publisher timestamp from the GDT wire, encoded
  as a decimal nanosecond string. The backend currently wraps the stand's
  monotonic timestamp in an epoch-shaped value.
- `timestamp`: publisher nanoseconds converted to graph milliseconds (including
  fractional milliseconds, subject to JavaScript number precision). Graphs
  compare timestamps directly, so plotted topics must share a clock domain.
  GDT does not identify clock domains or detect clock resets. Out-of-order
  timestamps are ignored within a declaration. After a publisher clock reset,
  redeclare all affected topics or reload the dashboard before comparing traces.
- `receivedAtMs`: local wall-clock time when the browser GDT accepted the frame.
  AGE is the elapsed time since the receipt of the last displayed value, not
  network latency or sensor age. A replayed/cached value can have a recent
  receipt. Local wall-clock changes can affect AGE; negative ages are clamped.
- `freshness.availability`: `not-received`, `last-known`, or `unavailable`.
  `freshness.lastReceivedAtMs` records the last accepted topic frame, including
  one that explicitly marks a field unavailable. The sample's receipt time
  identifies the last displayed value.

For P&ID freshness handling, see the [viewer integration](frontend/packages/webconsole/src/modules/pid/README.md).

The backend does not propagate stand undeclaration or a trustworthy connection
health signal through this API, and it may skip failed samples. Silence alone
cannot distinguish a slow topic, a disconnected sensor, or a stopped stream.
GDT does not declare expected update rates or distinguish real from simulated
streams. Age-based alarms require an explicit freshness policy.

### Retention and lifecycle

The provider keeps up to 3,601 points and one hour of source time per numeric
channel, whichever limit is reached first. Samples with identical graph
timestamps replace the previous point. High-rate streams therefore retain less
than an hour. Older source frames do not replace the last accepted value or
reset its age. Explicit missing readings break the next graph segment; silence
alone does not imply a gap.
The in-memory buffer does not provide logging, replay or historical backfill.
Redeclaration clears that topic's history. After the last dashboard subscription
is removed, the provider stops listening; a later read/subscribe can recover
GDT's current snapshot but not intervening samples. The underlying GDT transport remains
active independently of the provider subscription. Snapshots remain immutable
and identity-stable between accepted updates.

## Demo and saved settings

- Demo uses fixed channel names, units and default trace styles, with 1 Hz
  sampling and up to 3,601 samples (one hour) per channel. One provider owns the
  timer/history, regardless of the number of open panels.
- The subscription follows the dashboard lifetime, not individual panels.
  Removing/hiding panels does not interrupt the shared feed. On dashboard
  unmount the last subscription stops the timer; the demo retains its last
  bounded history until the next subscription. There is no backfill of samples
  during the unsubscribed period.
- A channel disappearing from a source does not erase its saved layout, graph
  or telemetry settings.
- Pass projected `readings` or `series` and `origin` to the UI modules, or
  inject a `DashboardDataSource` into the canvas.

## Testing

From `frontend/`, after installing dependencies appropriate to your OS:
Rebuild GDT first so its generated exports match the source.

```sh
npm run build -w @river-dash/global-data-source -- --force
npm run test -w @river-dash/global-data-source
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

`src/data/gdtDataSource.test.ts` exercises the read-only port and
an in-memory GDT transport, without opening a socket. It covers discovery,
local/writable filtering, invalid frames, zero variants, nested paths, 64-bit
precision, clock modes, cross-topic alignment under delayed/out-of-order arrival,
sub-millisecond timing, zero-time graph anchors, receipt age, bounds, gap markers
and lifecycle.

Additional browser checks in an isolated test environment:

1. Load the GDT URL without a stand feed. Both data panels must show Stream with
   no demo readings; the backend can be running while the catalog is empty.
2. With an approved isolated telemetry fixture, check declaration-only rows,
   received values, numeric drag/drop, and matching graph/table values.
3. Stop the fixture. Values should remain last-known and AGE should increase;
   no synthetic values or automatic stale alarms should appear.
4. Verify re-declaration, unavailable branches, source-clock selection and
   saved graph settings. Confirm controls still identify their mock source.
5. Return to the default URL; confirm the demo still works independently.


## Optional telemetry receipt metadata

`DataSnapshot.feeds` is optional metadata describing one declared publisher topic
(or the single simulated feed). It is independent of flattened channel fields,
which may be inactive or event-driven. The GDT adapter uses the last accepted
receipt and clears metadata on redeclaration/removal. Older rejected frames do
not reset receipt age. `maxSilenceMs` is optional and is an explicitly approved
maximum browser receipt interval, not a measured sample rate. Add reviewed
per-topic limits to `streamSilenceLimits` in `data/dashboardDataSource.ts`; the
map is intentionally empty by default. Demo has a known 1 s generation schedule
and a demo-only 5 s silence limit. Replay does not generate stale alarms. A
missing sample, unavailable receipt clock, or unconfigured limit never implies
freshness or stand health. Operational status is independent of telemetry freshness. See the
[status bar documentation](frontend/packages/webconsole/src/components/StatusBar/README.md)
for connection reports, command tracking, and logs.
