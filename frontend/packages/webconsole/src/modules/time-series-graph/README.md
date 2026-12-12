# Time-series graph

`TimeSeriesGraphModule.tsx` plots configured numeric GDT topic fields. The
Settings panel supports a 5–3600 second window, end offset, tick interval,
manual Y limits, auto-fit, and reset. The plot supports axis panning and zoom,
pause/resume of its time anchor, line visibility, colors, and four line styles.
Telemetry rows can be dragged into a graph; graph instances also take a
one-time snapshot of eligible numeric topic declarations when initialized.

Settings are validated and stored independently per graph instance and are
included in named layout snapshots. Numeric sample history is bounded by the
GDT graph adapter; changing the visible range does not pause collection. All
traces share one Y axis, so channels with different units can produce an
unhelpful scale. The module is a visualization, not an alarm or control loop.

## Implementation files

- `GraphPlot.tsx` renders the responsive SVG plot and handles pointer, wheel,
  keyboard, and plot-level interactions.
- `graphMath.ts` implements time filtering, axis scales, pan, and zoom math.
- `graphSettings.ts` defines settings, validation, channel styling, and
  persistence.
- `useGdtGraphLines.ts` manages topic subscriptions and bounded graph samples.
- `toGraphSeries.ts` maps readings into plotted series; `types.ts` defines
  graph-specific types; `index.ts` exposes the module API.
- `TimeSeriesGraphModule.module.css` styles the plot and settings panel.
- `*.test.ts` covers graph math, settings, drag/drop, and GDT line behavior.

See [Graph controls](../../../../../../docs/GRAPH_CONTROLS.md) for operator
instructions and [Dashboard data inputs](../../../../../../docs/DATA_SOURCES.md)
for source and freshness limitations.
