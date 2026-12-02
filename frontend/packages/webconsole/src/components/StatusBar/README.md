# Status bar — initial implementation

## UI and scope

- Visible by default, docked at the bottom (32 px). Dock at top or bottom from
  the menu; it is not a floating/drag-resizable module. The canvas continues
  to use its existing ResizeObserver; no module geometry logic changed.
- Menu icon lives in the bar. Shift+S hides/restores the whole bar; Shift+M
  opens the menu even while hidden. Preferences reset on page reload and do
  not belong to saved layouts. Viewers can use presentation preferences but
  retain existing view-only account restrictions.
- Click the telemetry summary to view feed details and the latest 20 relevant
  messages from the existing bounded session event log. The main bar shows
  the latest relevant message; normal unsolicited reports do not replace it.
- Neutral background for information; caution tint for stale receipt or the
  latest warning; error tint for local console errors or the latest error.
  Severity text is shown as well as color. Historical errors are not treated
  as active alarms. Existing module controls and event log remain intact.
- Layout, fullscreen and sign-out errors come from the console. Command
  messages are explicitly **Mock**, even when experimental Stream is selected.
  Requests, responses, and reports are kept distinct; acceptance is not a
  confirmed physical outcome.

## NILE documentation and data policy

NILE Console_Dashboard Design / NILE Console Spec, Status Bar section (page 6
of the PDF): VS Code-style system messages, warning/error severity color,
command information. The preliminary layout (page 2) shows a bottom bar.
The earlier project feedback prohibits unsupported rates and age-based alarms.
NILE common `comms/stream/value_record.rs` measures periods by declaration
handle, but the current River Dash GDT `Topic_ds` wire declaration contains no
expected interval. Observed periods are not approved timeout policy.

Use browser receipt age, never publisher timestamp or sensor health, with an
explicit feed-level silence limit. The demo source generates every 1 s and
uses a 5 s demo-only threshold. The experimental GDT provider supports a
per-topic policy map (`data/dashboardDataSource.ts`, `streamSilenceLimits`),
empty until the NILE team approves limits. Unknown, absent, and replay feeds
are not called stale. The 500 ms UI clock detects silence without new packets.
Inactive ADT fields are not counted as individual stale sensors. No inferred
connection state, test-stand safety state, or hardcoded Hz is displayed.

## Validation / remaining work

From `frontend/`:

```sh
npm ci
npm run build -w @river-dash/global-data-source
npm run build -w @river-dash/webconsole
npm run test:data -w @river-dash/webconsole
npm run test:ui -w @river-dash/webconsole -- status-bar.spec.ts
```

TypeScript build configuration passed using the uploaded dependencies. Four
status model and ten GDT tests passed using Node's test runner with a temporary
loader mapping their Vitest `test` imports to Node (14/14). A demo metadata
Vitest test and two Playwright browser tests were added; the full Vite/Vitest
and browser runs were blocked because the archive contained Windows-only
Rolldown native bindings. ESLint reports the existing App authentication effect
violation; no other errors in the checked changed source files. No real stand
was connected or commands issued.

Before operational deployment: approve topic-specific timing, route authoritative
NILE/stand/backend warnings and command responses through an appropriate event
source, and decide how active critical alerts remain visible even when the
optional status bar is hidden. This component is not a safety interlock, active
alarm manager, or a replacement for persistent logging. Complete browser checks
on the supported development environment, including resizing, fullscreen,
shortcuts, viewer permissions and compact-width status legibility.
