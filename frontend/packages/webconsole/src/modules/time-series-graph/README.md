# Time-series graph

`TimeSeriesGraphModule.tsx` plots configured numeric GDT topic fields. The
Settings panel supports a 5–3600 second window, end offset, tick interval,
manual Y limits, auto-fit, and reset. The plot supports axis panning and zoom,
pause/resume of its time anchor, line visibility, colors, and four line styles.
Telemetry rows can be dragged into a graph; graph instances perform an initial
catalog scan for eligible numeric topic declarations when initialized.

Settings are validated and stored independently per graph instance and are
included in named layout configurations. Numeric sample history is bounded by
`useGdtGraphLines`; changing the visible range does not pause collection. All
traces share one Y axis, so channels with different units can produce an
unhelpful scale. The module is a visualization, not an alarm or control loop.

## Implementation files

- `GraphPlot.tsx` renders the responsive SVG plot and handles pointer, wheel,
  keyboard, and plot-level interactions.
- `GraphSettingsPanel.tsx` renders controlled time and axis settings; it owns
  only the draft text for bounded numeric fields.
- `GraphTraceEditor.tsx` renders controlled GDT trace selection and styling
  controls without owning graph settings persistence or data subscriptions.
- `graphMath.ts` implements time filtering, axis scales, pan, and zoom math.
- `graphSettings.ts` defines settings, validation, channel styling, and
  persistence.
- `useGdtGraphLines.ts` consumes shared topic/binding updates and manages
  bounded graph samples; `types.ts` defines graph-specific types.
- `index.ts` exposes the module API.
- `TimeSeriesGraphModule.module.css` styles the plot and settings panel.
- `*.test.ts` covers graph math, settings, drag/drop, and GDT line behavior.

See [Graph controls](../../../../../../docs/GRAPH_CONTROLS.md) for operator
instructions and [Dashboard data inputs](../../../../../../docs/DATA_SOURCES.md)
for source and freshness limitations.
