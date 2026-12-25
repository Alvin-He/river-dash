# Time-series graph

`TimeSeriesGraphModule.tsx` plots configured numeric scalar GDT topics. The
Settings panel supports a 5–3600 second window, end offset, tick interval,
manual Y limits, auto-fit, and reset. The plot supports axis panning and zoom,
pause/resume of its time anchor, line visibility, colors, and four line styles.
Numeric telemetry rows can be dragged into a graph. A topic must resolve when
the graph subscribes; graph lines do not discover later declarations. Text,
enum, and structured topic values are not plotted.

Settings are validated and stored independently per graph instance and are
included in named layout configurations. Numeric sample history is bounded by
`useGdtGraphLines`; changing the visible range does not pause collection. All
traces share one Y axis, so channels with different units can produce an
unhelpful scale. The module is a visualization, not an alarm or control loop.

## Implementation files

- `GraphPlot.tsx` renders the responsive SVG plot and handles pointer, wheel,
  keyboard, and plot-level interactions.
- `GraphSettingsPanel.tsx` renders controlled time and axis settings.
- `GraphTraceEditor.tsx` renders whole-topic trace selection and styling.
- `graphMath.ts` implements time filtering, axis scales, pan, and zoom math.
- `graphSettings.ts` defines settings, validation, channel styling, and
  persistence.
- `useGdtGraphLines.ts` subscribes directly to resolved numeric topics and
  manages bounded graph samples; `types.ts` defines graph-specific types.
- `index.ts` exposes the module API.
- `GraphPlot.module.css` retains the dense SVG plot, axis, and trace geometry;
  graph controls and settings use Tailwind utilities.
- `*.test.ts` covers graph math, settings, drag/drop, and graph history.

See [Graph controls](../../../../../../docs/GRAPH_CONTROLS.md) for operator
instructions and [Dashboard data inputs](../../../../../../docs/DATA_SOURCES.md)
for source and freshness limitations.
