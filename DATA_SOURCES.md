# Dashboard data inputs

## Purpose

The Telemetry Overview, Time Series Graphs and configured live P&ID bindings
consume a shared, read-only data source. These modules do not generate data,
open network connections or depend on the Global Data Table (GDT) implementation.
Live monitoring is the default source. Demo mode provides eight synthetic
numeric channels for development and testing.

```text
App.tsx / controller/standProvider.ts (choose provider)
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
| `controller/standProvider.ts` | Session provider selection and composition. |
| `data/dashboardDataSource.ts` | Live telemetry source construction. |
| `data/standConnectionTopics.ts` | Retained connection/address report decoding and ordering. |
| `data/statusSource.ts` | Shared stand status, configured addresses and latest significant log. |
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

A test or replay provider can implement the same interface without changing
the live source. For example, a static fixture can supply:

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
receiving validated samples. For tests, compose the fixture into the canvas
provider through `StandProvider.dataSource`. The production provider factory
selects simulation or live monitoring; replay selection is not implemented.

## Read-only GDT integration

### Provider selection and local connection

The default dashboard URL selects live monitoring. On supported localhost
operator URLs the GDT WebSocket connects to the existing local backend on port
9090. The backend connects to the stand using its configured addresses; there
is no default stand destination hard-coded in the browser.

- Live: `http://localhost:5173/`
- Demo: `http://localhost:5173/?telemetrySource=demo`
- Offline live monitoring (test fixture): `http://localhost:5173/?experimentalStream=0`

The local operator connection screen precedes the live dashboard and uses the same retained status snapshot as the console menu. It does not initiate stand connections or modify destinations. Use its demo action or the console menu to switch between live and demo sessions. The legacy
`telemetrySource=gdt&experimentalStream=1` URL still selects live monitoring.
`timestampClock=monotonic` (default) or `timestampClock=unix` specifies the
publisher clock convention; it is metadata only. An empty or disconnected live
source never falls back to demo data.

The experimental stream is restricted to local testing, not production or
viewer/tunnel access. The local-only guard is not an authorization mechanism. The backend rejects
client data on this read-only WebSocket; command and address ingress are not
available through it.
Live sessions do not instantiate the mock controller or simulator. The stand
controller reads the stand's `Valve States` record and `System State Class` enum
through configured bindings, using their declared fields and enum labels. It does
not read the backend's command-derived `Valve_*` topics as valve telemetry. The
communication log and status bar consume observed live commands and stand
logs; the log also records reported
connection changes. History is limited to the latest 500 observed events and
is not a persistent backend log.
Simulation sessions use the mock controller and demo telemetry only.
See the [stand provider documentation](frontend/packages/webconsole/src/controller/README.md#stand-provider-selection).

### Stand connection configuration

The backend accepts explicit startup destinations through these optional
process environment variables:

| Variable | Existing NILE client |
| --- | --- |
| `RIVER_DASH_NILE_STREAM_ADDR` | Telemetry TCP stream |
| `RIVER_DASH_NILE_COMMAND_ADDR` | Command TCP connection |

Each value is an IP address with a nonzero port (IPv6 requires brackets).
Unset variables leave the respective client disconnected. Invalid values fail
startup; there is no default destination, browser-controlled override, or
automatic retry. Use the configured ports from the actual stand. NILE Stand
2.3.0's `stand_config.rs` defaults to stream port 8369 and command port 8370,
but these are configurable in NILE itself.

For an isolated local test fixture, set the addresses in the same PowerShell
session used to start the backend, substituting the fixture's actual ports:

```powershell
$env:RIVER_DASH_NILE_STREAM_ADDR = "127.0.0.1:8369"
# Only set a command destination when the test fixture exposes that service.
# $env:RIVER_DASH_NILE_COMMAND_ADDR = "127.0.0.1:8370"
cd backend
cargo run --bin main
```

Restart the backend to change the destination; remove an environment variable
to leave that client disconnected. Configured addresses are delivered to the
existing address subscribers after both clients initialize. The existing topics
`nile_stand_stream_addr` and `nile_stand_command_addr` are now retained read-only
Message reports for browser bootstrap. They identify configured destinations,
not connection success, and are excluded from telemetry channels. The live
operator connection screen and menu show the addresses and independent connection reports, clearing
both on browser disconnect. A missing address report is displayed as Not reported.

The browser stream remains read-only, including address and command ingress.
The existing local development origin restriction does not authorize users;
endpoint visibility in the operator interface is a presentation choice, not a
confidentiality boundary for streamed topics.

### Input boundary

`GlobalDataTable.get_remote_read_topics()` exposes network-origin declarations
in `Read` mode only and their latest accepted wire sample, if any.
`REMOTE_TOPIC_CHANGED` signals changes to that catalog or successful updates.
Network decoding can mutate GDT's typed values, so the read-only API retains
the last accepted wire payload separately. A declaration
contains layout only; its placeholder values are never treated as measurements.
The adapter uses a two-method `RemoteTopicReader` port and has no write API.
Local mock topics and writable remote topics are excluded. The NILE-specific
input policy also excludes the exact River Dash-generated connection/address,
command/response, message and `Valve_*` placeholder topic names declared in
`backend/src/intake`. It retains all other read-only declarations, including
stand classifications, faults, versions and dynamically configured sensor names.
No name-prefix or fixed sensor-list heuristic is used. This filter is an input
selection policy, not an authorization boundary.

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

The NILE `Valve States` record is a special case: duplicate root field labels
and the known mislabeled `Fuel Fill Valve` field are flagged as ambiguous. The
raw table preserves their declared labels and values, with an ambiguity notice;
they cannot drive diagram bindings or graphs. This policy is configured for the
actual NILE report rather than applied to arbitrary sensor records.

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
  GDT does not identify clock domains. Out-of-order timestamps are ignored
  within a declaration. On reconnect, a restarted timestamp or incompatible
  declaration resets affected graph history. A clock reset without an observed
  disconnect or redeclaration may require reloading before comparing traces.
- `receivedAtMs`: local wall-clock time when the browser GDT accepted the frame.
  AGE is the elapsed time since the receipt of the last displayed value, not
  network latency or sensor age. A replayed/cached value can have a recent
  receipt. Local wall-clock changes can affect AGE; negative ages are clamped.
- `freshness.availability`: `not-received`, `last-known`, or `unavailable`.
  `freshness.lastReceivedAtMs` records the last accepted topic frame, including
  one that explicitly marks a field unavailable. The sample's receipt time
  identifies the last displayed value.

The P&ID resolves the same stable channel IDs through the selected provider,
not through a separate GDT subscription. The sample diagram is unbound until an
approved equipment-to-channel mapping is available. For binding configuration
and freshness handling, see the [viewer integration](frontend/packages/webconsole/src/modules/pid/README.md).

The browser transport reports connection loss, but the backend does not propagate
all stand disconnects or failed samples. Transport connectivity is not stand
connectivity. Silence alone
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
On a browser transport receive failure, GDT removes remote topics from the live
catalog and invalidates their samples before notifying subscribers. Local topics
are unaffected. The remote read-only history accessor retains disconnected
schemas (with `disconnected: true` and no sample) so graphs can retain their
points while current telemetry displays unavailable. Named remote reads and new
topic handles require a declaration from the new connection. Existing read
handles are historical; consumers must reopen them on disconnection. A retired
remote write handle cannot send into the replacement session.

An ordinary redeclaration clears that topic's history. After a disconnect, a
matching schema retains history and starts a new graph segment on the next
sample. A changed schema or a non-increasing first source timestamp resets that
topic's history to avoid mixing publisher timelines. Without a catalog-complete
message, disconnected historical channels remain until replaced or page reload.
A false or missing stand stream connection report also makes current telemetry
unavailable, while retaining numeric history. When the stream is reported
connected again, a cached sample invalidated during the outage is not reused;
a new sample is needed. The adapter does not assume that the backend can detect
all idle stand disconnects, or distinguish delayed frames from a new stand
session without a publisher session identifier. Connection loss does not recover
missed samples or establish stand health.
After the last dashboard subscription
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
5. Inject the static replay fixture into a test provider: headers should show **Replay**, only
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
3. Stop the fixture. If the backend reports a disconnected stand stream,
   current readings become unavailable and numeric history remains. If it
   does not detect the loss, values remain last-known and AGE increases. No
   synthetic values or automatic stale alarms should appear.
4. Verify redeclaration, unavailable branches, source-clock selection and
   saved graph settings. Confirm live controls are read-only.
5. Switch to demo mode in the console menu; confirm it works independently.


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
