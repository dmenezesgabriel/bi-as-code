# ADR-0061 — Chart families and the SVG renderer register on demand

Status: accepted
Date: 2026-12-27
Relates to: [ADR-0036](0036-chart-library-fixes-ship-as-a-vite-plugin.md), [ADR-0039](0039-an-exported-widget-module-references-the-engines-files.md), [ADR-0057](0057-a-page-loads-duckdb-and-charts-only-when-it-uses-them.md)

## Context

`src/web/src/features/widgets/charts/echart.tsx` imported `register-charts.ts`, which called `echarts.use()` with every chart family (bar, line, scatter, pie, funnel, treemap, sankey, candlestick, heatmap, map, radar, custom), every component and both renderers. The SPA build also forced every `echarts`/`zrender` module into one `echarts-*.js` vendor chunk. A route that drew only a bar chart or a line chart therefore fetched and registered the specialty families it never used, and the forced vendor group would keep them together even if registrations were moved behind dynamic imports.

The estimate from the round-one analysis was 75–95 KB gzip off cartesian-only chart pages. Measured on the 4-core GitHub Codespace `biac-perf-jqpwrwr7w9gc5pg6` (2026-12-27), A = `origin/master` (`04d4b630`), B = this change, docs `components/bar-chart` has 20 canvas bar charts plus one `renderer="svg"` example:

| Metric                                                  | A (before)        | B (after)               | Change                        |
| ------------------------------------------------------- | ----------------- | ----------------------- | ----------------------------- |
| Docs `components/bar-chart` JS raw bytes requested      | 2,811,129         | 2,647,036               | −164,093 B (−5.8%)            |
| Docs `components/bar-chart` JS gzip bytes requested     | 817,466           | 766,465                 | −51,001 B (−6.2%)             |
| Docs `components/bar-chart` JS wire bytes (brotli q5)   | 817,763 (gzip)    | 719,956                 | −97,807 B (−12.0%)            |
| ECharts chunk raw / gzip                                | 904,735 / 299,493 | 717,541 / 239,153       | −187,194 / −60,340 B          |
| SVG registration chunk (only when an SVG chart renders) | in echarts chunk  | 19,901 raw / 8,386 gzip | added on SVG pages            |
| `chart-family` chunk raw / gzip                         | 80,290 / 25,949   | 83,470 / 26,892         | +3,180 / +943 B (feature map) |
| Docs `components/bar-chart` requests                    | 21                | 22                      | +1 (`register-svg` chunk)     |
| Example `orders-dashboard` JS gzip bytes requested      | 810,943           | 780,654                 | −30,289 B (−3.7%)             |
| Example `orders-dashboard` requests                     | 34                | 40                      | +6 specialty family chunks    |

The ECharts base chunk saves 60,340 B gzip; the docs page also pays 8,386 B gzip for the SVG renderer its example needs, so the net page saving is 51,001 B gzip. A canvas-only cartesian page pays no SVG chunk and saves about 60 KB gzip.

The residual orders-dashboard heap regression from ADR-0057 was checked with CDP heap snapshots on `c6393664` (before the lazy chart family, C) and `04d4b630` (A), after `HeapProfiler.collectGarbage`: snapshot `self_size` totalled 20,472,401 B (C) versus 20,437,896 B (A), a −34,505 B difference, and `JSHeapUsedSize` after GC was 13.7 MB versus 13.6 MB; the earlier 18.9 MB versus 21.7 MB before GC is uncollected garbage, not retained heap. No heap fix was needed.

## Decision drivers

- A cartesian-only page must not fetch or register pie, funnel, treemap, sankey, candlestick, heatmap/calendar, map/geo, radar, polar, custom or SVG ECharts code.
- The SVG renderer loads only when a chart's `renderer="svg"` asks for it; the app default is canvas.
- The default cartesian graph must keep Vite's cacheable vendor chunking without splitting the ECharts base into a chain of shared chunks (the automatic-only attempt produced 10+ extra chunks and 34 requests on a bar-chart page).
- Exported widget modules (ADR-0039) stay slim and keep working for canvas and SVG renderers.
- Chart output, including the print path and the docs pages that use `renderer="svg"`, must stay pixel-identical.

## Options considered

| Option                                                                                 | Pro                                                                                           | Con                                                                                                                                              |
| -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Keep every family registered in `echart.tsx`                                           | Simplest                                                                                      | Every chart page pays for every family                                                                                                           |
| Split every chart widget into its own lazy chunk                                       | Smallest per-widget graph                                                                     | One extra request per chart kind on a chart-heavy page (rejected in ADR-0057)                                                                    |
| Dynamic-import each family from `chartFeaturesFor(option, renderer)` in EChart         | Only named families load; option-driven, no widget annotation; SVG on demand                  | A chart's first paint waits for its family chunk; option mapping must cover calendar `baseOption`/`media`, map `geo`, polar and radar components |
| Keep the forced `echarts` vendor group                                                 | One cacheable chunk                                                                           | Captures every family, defeating the split                                                                                                       |
| Remove the `echarts` vendor group entirely                                             | Families split naturally                                                                      | Rolldown hoists the shared base into 10+ extra chunks, giving 34 requests on a bar-chart page                                                    |
| Group only the shared base in `echarts`, leave specialty modules to automatic chunking | One base vendor chunk, one chart-family chunk, specialty families only on pages that use them | Needs a maintained path list of specialty modules                                                                                                |

## Decision

- `src/web/src/features/widgets/charts/register-charts.ts` registers only the base: `BarChart`, `LineChart`, `ScatterChart`, the shared components (grid, tooltip, legend, mark area/line/point, aria, label layout, brush, hidden toolbox) and `CanvasRenderer`. `register-exported-charts.ts` keeps its BarChart-only slim registration without the SVG renderer.
- Each specialty family has a side-effect registration module under `src/web/src/features/widgets/charts/registrations/`: `register-pie.ts`, `register-funnel.ts`, `register-treemap.ts`, `register-sankey.ts`, `register-candlestick.ts`, `register-heatmap.ts` (with `VisualMapComponent`), `register-calendar.ts` (heatmap, calendar, timeline for `media`, visualMap), `register-map.ts` (map, geo, visualMap; scatter is base), `register-radar.ts` (radar chart and component), `register-polar.ts` (`PolarComponent`; bar is base), `register-waterfall.ts` (`CustomChart`) and `register-svg.ts` (`SVGRenderer`).
- `chart-registration.ts` maps an ECharts option and renderer to the needed features: series types for pie/funnel/treemap/sankey/candlestick/heatmap/map/radar/custom; `baseOption` for calendar; `calendar`/`media` for the calendar bundle; `geo` for map; `polar` and `radar` for their components; and `renderer === "svg"` for SVG. `EChart` starts the missing feature imports in an effect, shares one pending promise per feature, and only initialises or applies the option once every needed feature is loaded; a family change remounts after its registration lands. `loadChartFeatures` retries a failed import on a later attempt. `use-map-source.ts` awaits the map feature before calling `echarts.registerMap`, because ECharts installs that implementation with the map chart family rather than in core.
- `src/cli/commands/build.ts` keeps an `echarts` vendor group for the shared base but excludes specialty chart/component/coord/layout/SVG module paths (`SPECIALTY_CHART_MODULES`) so automatic chunking keeps each specialty family with the on-demand registration chunk that imports it. The build unit test and static-build integration test assert the group list and the lazy `chart-family` chunk.
- `chart-registration.unit.test.tsx` covers the option-to-feature map for every family, the cartesian-free case and SVG, and proves a cartesian chart loads only the SVG renderer while a pie chart then loads only the pie family; `map.unit.test.tsx` exercises awaiting map registration before `registerMap`.

## Consequences

- A cartesian chart page loads the `echarts` base chunk, one `chart-family` chunk carrying every chart widget's option builders, and at most an SVG or specialty registration chunk; a prose page still loads none of them.
- The measured net saving on docs `components/bar-chart` is 51,001 B gzip (60,340 B on the ECharts chunk minus the 8,386 B SVG chunk minus 943 B of feature-map code), below the 75–95 KB estimate. Pages without an SVG chart keep the full ~60 KB gzip saving.
- Specialty pages pay one extra request per specialty family (orders-dashboard 34→40); the family chunks are cached immutably and shared by every chart of that family on the page.
- `orders-dashboard` retained heap is unchanged after GC; the harness's pre-GC `JSHeapUsedSize` fluctuates with V8 garbage collection, not with retained chart-family state.
- Five screen screenshots (prose, docs bar-chart, orders-dashboard, histogram print-media and bar-chart screen) and the 15-page print PDF of docs `components/histogram` (which includes `renderer="svg"` charts) are pixel-identical between A and B; all 15 PDF pages compare with 0 differing pixels.
