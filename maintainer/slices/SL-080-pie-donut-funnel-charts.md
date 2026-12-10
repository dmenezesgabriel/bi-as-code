# SL-080 — Pie, donut and funnel charts from a query, with legend toggle cross-filtering

Milestone: Phase 13 (chart parity, remainder) · State: in-progress · Depends on: — · Closes: —

## Outcome

A page declares `<PieChart>` (a donut when `innerRadius` is set) or `<FunnelChart>` over a named ` ```sql ` fence, and toggling a category in the chart's legend publishes a category clause that every `filters`-declaring widget on the page re-queries against.

## Demo

1. Cold start: `bin/biac dev`, open `http://localhost:5173/orders-dashboard`.
2. The page shows "Order mix by channel" as a donut (`data="channel_mix"`, `category="channel"`, `value="orders"`, `innerRadius={55}`, `select="crossfilter"`, `filters={["channel"]}`), "Checkout funnel" as ordered stages (`data="checkout_funnel"`, `category="stage"`, `value="sessions"`, `legend`) and "Sessions by channel" as the `filters={["channel"]}` consumer (`data="sessions_by_channel"`, `x="channel"`, `y="sessions"`).
3. Click `Marketplace` in the donut's legend: the slice hides and "Sessions by channel" re-queries to Direct and Partner; the funnel keeps all four stages.
4. Click `Marketplace` again: every widget returns to the full result.
5. Set `innerRadius={0}` (or drop the prop): the same block draws a full pie.
6. `bin/biac build && bin/biac preview`: both blocks render from the static build, and step 3 still works there.
7. Reload: the legend state resets; the URL is unchanged (cross-filter selection is session state, ADR-0004).

## Who else implements this

| Repo      | Has it  | Entry points                                                                                                                                                                                                                            | Approach in one line                                                                                                                                                                          |
| --------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| evidence  | FULL    | `core/src/user-components/tags/pie_chart/schema.ts`, `core/src/user-components/tags/pie_chart/PieChart.svelte`, `core/src/user-components/tags/funnel_chart/schema.ts`, `core/src/user-components/tags/funnel_chart/FunnelChart.svelte` | One ECharts `pie` series (`radius: [inner_radius, r]`, `inner_radius` default `"40%"`) and one `funnel` series with `sort: 'none'`; both query `category` + `value` in SQL and read `filters` |
| framework | PARTIAL | `examples/hotel-bookings/src/components/donutChart.js`, `docs/chart.js`, `docs/imports.md`                                                                                                                                              | No chart tag: the author writes a JS module (`d3.arc` + `d3.pie`, or Observable Plot) and the markdown imports it; no filters, no legend cross-filter                                         |
| mosaic    | ABSENT  | `packages/vgplot/plot/src/interactors/Toggle.js`, `packages/vgplot/plot/src/legend.js`, `packages/vgplot/spec/src/spec/marks/Marks.ts`                                                                                                  | No pie/funnel mark in the spec. It supplies only the selection semantics: a legend toggle writes a clause (`Toggle`), which is the mechanism we port                                          |
| streamlit | ABSENT  | `lib/streamlit/elements/vega_charts.py`, `lib/streamlit/elements/plotly_chart.py`, `lib/streamlit/elements/echarts_chart.py`                                                                                                            | No first-party pie/funnel widget: the user passes a Vega-Lite/Plotly/ECharts spec through a generic wrapper; selections arrive as a `selection` state, not a cross-filter                     |

**Count:** 2 of 4 reach the capability at all, 1 of 4 as a first-class tag with a query binding. Build it: the BI-as-code reference — the one whose tag surface we follow — has both, and `maintainer/research/widget-catalog.md` already names `<PieChart>` and `<FunnelChart>` as parity rows. The legend pivot it needs (a colour channel toggling a clause) exists in mosaic and is already ported here.

## Implementation inventory

### evidence

| Concern                        | Files                                                                                                                                                                                                                                                                                                            |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Data model / schema            | `core/src/user-components/tags/pie_chart/schema.ts`, `core/src/user-components/tags/funnel_chart/schema.ts`                                                                                                                                                                                                      |
| Pipeline / execution           | `core/src/user-components/tags/pie_chart/build-pie-chart-sql.ts`, `core/src/user-components/tags/funnel_chart/build-funnel-chart-sql.ts`                                                                                                                                                                         |
| Client / state                 | `core/src/user-components/tags/pie_chart/PieChart.svelte`, `core/src/user-components/tags/funnel_chart/FunnelChart.svelte`, `core/src/user-components/tags/echarts/CustomLegend.svelte`                                                                                                                          |
| UI entry point                 | `core/src/user-components/tags/pie_chart/user-component.ts`, `core/src/user-components/tags/funnel_chart/user-component.ts`                                                                                                                                                                                      |
| Persistence of state           | none — no URL or storage persistence for a chart's legend; the query is re-read on every filter change                                                                                                                                                                                                           |
| Empty / error / loading states | schema validators (`validateEmptyAttributes`, `expressionHasAggregation`), SQL builder returns no config without a table; the ECharts wrapper's loader covers loading                                                                                                                                            |
| Accessibility specifics        | no explicit aria wiring in either chart; the shared ECharts wrapper is the only chart surface                                                                                                                                                                                                                    |
| Edge cases it handles          | pie: label radius shrinks with the longest name (`PieChart.svelte` outer radius), legend swaps labels for a custom legend, `pct` adds a percentage line; funnel: `sort: 'none'` keeps SQL order, `funnel-labels.ts` sizes and places stage labels (inside → beside when narrow), spacer segments carry the `gap` |
| Tests                          | `core/src/user-components/tags/pie_chart/pie_chart.test.ts`, `core/src/user-components/tags/funnel_chart/funnel_chart.test.ts`, `core/src/user-components/tags/funnel_chart/funnel-labels.test.ts`                                                                                                               |
| Escape hatches                 | `core/src/user-components/common/echarts-options-attributes.ts`, `core/src/user-components/common/tooltip-fields.ts`, `core/src/user-components/common/color-scale-utils.ts`                                                                                                                                     |

### mosaic

| Concern            | Files                                                                         |
| ------------------ | ----------------------------------------------------------------------------- |
| Client / state     | `packages/mosaic/core/src/Selection.ts`, `packages/vgplot/plot/src/legend.js` |
| Gesture            | `packages/vgplot/plot/src/interactors/Toggle.js`                              |
| No pie/funnel mark | `packages/vgplot/spec/src/spec/marks/Marks.ts`                                |

### framework

| Concern        | Files                                                                   |
| -------------- | ----------------------------------------------------------------------- |
| UI entry point | `examples/hotel-bookings/src/components/donutChart.js`, `docs/chart.js` |
| Pipeline       | `docs/imports.md` (a module imported by a page is hashed and served)    |

### streamlit

| Concern                       | Files                                                                                                                        |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| UI entry point                | `lib/streamlit/elements/vega_charts.py`, `lib/streamlit/elements/plotly_chart.py`, `lib/streamlit/elements/echarts_chart.py` |
| Empty / error / accessibility | `lib/streamlit/elements/vega_charts.py` (selection state starts empty, `normalize_alt` validates the spec)                   |

### Where the references disagree

| Point                   | evidence                                                                              | Ours (decision)                                                                                                                                                                 |
| ----------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Default shape           | `inner_radius` default `"40%"` — a donut unless the author asks for a pie             | `innerRadius` default `0` — a pie; a donut is the opt-in (`innerRadius={55}`). A full pie is the plainer read and the tag is named `<PieChart>`                                 |
| Legend default          | pie `false` (labels outside), funnel `false` (names inside stages)                    | pie `true` (names move to the legend so toggling is discoverable), funnel `false` (stage names stay inside), both overridable                                                   |
| Negative / null measure | passed through to ECharts; a negative slice draws nothing but keeps its label         | dropped before the model — a share of a whole cannot be negative; all-dropped renders the empty face                                                                            |
| Duplicate category rows | drawn as duplicate slices (the fence's `group by` is assumed)                         | same: rows pass through in SQL order; we do not silently aggregate what the fence returned                                                                                      |
| Stage labels            | custom `funnel-labels.ts` measures and places labels, moving them outside when narrow | ECharts' own `label.position: "inside"` plus a `labelLayout` that truncates each label to its stage's row width and withholds one a stage cannot hold; no custom measurer in v1 |
| Cross-filter gesture    | none — evidence's pie/funnel publish no selection                                     | legend toggle publishes `clauseList(category, enabled)` (mosaic's `Toggle`); no slice/segment click in this slice                                                               |

## Trade-offs and what we adopt

| Axis              | Options seen (repo → approach)                                                                           | Trade-off                                                                                             | Our choice, and why                                                                                                                                                                    |
| ----------------- | -------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Model shape       | evidence → one SQL builder per chart, each aggregating `category` + `value`; framework → author's own JS | two per-chart models duplicate the same projection                                                    | One `toCategoryShares` model for both charts: slices and stages are the same fact (category → non-negative measure, SQL order, total). One module, one drop rule, no clone for `jscpd` |
| Gesture           | evidence → no selection; mosaic → `Toggle` writes a clause, legend hide/show is local emphasis           | adding a click interactor means a new datum key (pie's click `value` is the number, not the category) | Legend toggle only, via the existing `use-legend-select.ts` seam (`legendSelectTarget({ series: category }, values)`); slice-click selection is a separate slice                       |
| Donut             | evidence → one tag + `inner_radius`; framework → a bespoke JS module                                     | a second `<DonutChart>` tag would fork the option builder                                             | `innerRadius` prop on `<PieChart>`: one series, one option builder, one set of states                                                                                                  |
| Stage order       | evidence → `sort: 'none'`; ECharts default → value descending                                            | re-sorting hides a query's `order by` and lets a data change reorder the story                        | `sort: 'none'` — the fence owns the SQL, the same rule every other widget follows                                                                                                      |
| Value formatting  | evidence → `value_fmt` on labels and tooltip; ours → `formatValue` presets                               | a raw number in a currency funnel reads wrong                                                         | `valueFmt` through `formatValue`, validated at option-build time so a bad code lands on the error face                                                                                 |
| Percentage labels | evidence → `pct` + `pct_fmt`                                                                             | a second label line only visible when the legend is off                                               | out of scope in v1; the tooltip carries value and share                                                                                                                                |

## Gap analysis — what we already have vs the references

| Concern       | Ours today (file)                                                                                                                                     | Best reference (file)                                                | Gap                                                                                                                              |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Tag surface   | `src/web/src/features/pages/markdown-page.tsx` maps no `PieChart`/`FunnelChart`                                                                       | evidence `core/src/user-components/tags/pie_chart/user-component.ts` | absent                                                                                                                           |
| Query binding | `src/web/src/features/widgets/charts/bound-chart.tsx` + `use-chart-rows.ts` resolve `data` against the page registry for every chart kind             | evidence `build-pie-chart-sql.ts`                                    | present and reusable — no chart issues its own query                                                                             |
| Model         | `src/web/src/features/widgets/charts/to-heatmap.ts` is the closest precedent (first-appearance order, drops null/non-numeric)                         | evidence `PieChart.svelte` builds items inline                       | absent for category→measure; the drop rule exists only inside the heatmap                                                        |
| Option        | `src/web/src/features/widgets/charts/to-option.ts`, `to-heatmap-option.ts`                                                                            | evidence `PieChart.svelte`, `FunnelChart.svelte` option literals     | absent; `echart.tsx` does not register `PieChart`/`FunnelChart` from `echarts/charts`                                            |
| Cross-filter  | `src/web/src/features/widgets/charts/use-legend-select.ts` publishes `clauseList(field, enabled)` and is wired by `bound-chart.tsx` for series charts | mosaic `packages/vgplot/plot/src/interactors/Toggle.js`              | present — needs only a category-field legend target, no module change                                                            |
| States        | `src/web/src/features/widgets/charts/states.tsx` (`ChartResult`/`ChartEmpty`)                                                                         | evidence loader + error handling                                     | present and reusable                                                                                                             |
| Aria          | `src/web/src/features/widgets/charts/to-option.ts` `describeChart` + `AriaComponent` in `echart.tsx`                                                  | none in evidence                                                     | present for series/histogram/heatmap; `describeChart` would mislabel a pie as a histogram (`"value" in props`) — extend it in T2 |
| Docs          | `docs/pages/components/{bar-chart,line-chart,area-chart,scatter-chart,histogram,heatmap}.md`                                                          | —                                                                    | absent for both                                                                                                                  |
| Stories       | `src/web/src/features/widgets/charts/*.stories.tsx` incl. `states.stories.tsx`                                                                        | —                                                                    | absent for both                                                                                                                  |

Nothing in the ledger claims any part of this as shipped.

## Deviations

- The donut's channel clause cannot narrow the region bar (the orders data carries no `channel`) nor the funnel (a stage's row sums every channel, so it cannot also carry one channel value; a per-channel row set would draw each stage three times). The demo pairs the donut with a `filters={["channel"]}` sessions-by-channel bar instead, which is the honest consumer of the clause.
- No slice/segment click selection: the point interactor predicates `params.value[0]`, which on a pie is the slice's number; predicating the category needs a datum-key seam. Owned by the interaction slice that ports mark-click selection to non-cartesian charts.
- No `pct`/`pctFmt`, `align`, `labelPosition`, `gap`, metric mode, `tooltip_fields` or raw `echarts_options` escape hatch: evidence's extras are not part of the capability the backlog row names. A later polish slice may add `gap`/`labelPosition` if the fable shows labels crowding.
- No client-side aggregation of duplicate categories: the fence's `group by` owns it, stated in the model's doc comment.

## Open decisions

None outstanding. The tag names, the shared model, the drop rule, the default shape and the legend defaults are decided above.

## Surface

| Layer  | Files                                                                                                                                                                                                                                                                                                                |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| engine | none — the tags are client components; `src/engine/` needs no change                                                                                                                                                                                                                                                 |
| client | `src/web/src/features/widgets/charts/to-category-shares.ts`, `share-option.ts`, `to-pie-option.ts`, `to-funnel-option.ts`, `pie-chart.tsx`, `funnel-chart.tsx`, `src/web/src/features/widgets/charts/types.ts`, `echart.tsx`, `src/web/src/features/pages/markdown-page.tsx`                                         |
| ui     | `src/web/src/features/widgets/charts/pie-chart.stories.tsx`, `pie-chart.mdx`, `funnel-chart.stories.tsx`, `funnel-chart.mdx`                                                                                                                                                                                         |
| docs   | `docs/pages/components/pie-chart.md`, `docs/pages/components/funnel-chart.md`, `docs/data/checkout-stages.csv`                                                                                                                                                                                                       |
| demo   | `pages/orders-dashboard.md`, `data/checkout-stages.csv` (the pie reads the existing `data/channels.csv`)                                                                                                                                                                                                             |
| tests  | `src/web/src/features/widgets/charts/to-category-shares.unit.test.ts`, `to-category-shares.property.test.ts`, `to-pie-option.unit.test.ts`, `to-funnel-option.unit.test.ts`, `pie-chart.unit.test.tsx`, `funnel-chart.unit.test.tsx`, `test/e2e-browser/charts.spec.ts`, `test/e2e-browser/chart-selections.spec.ts` |

## Tasks

- [x] T1 — Model: `to-category-shares.ts` + `types.ts` (`CategoryShare`, `CategorySharesModel`, `CategorySharesSpec`); unit + `fast-check` property tests (retained rows are an order-preserving subsequence, drop rule totality, `total` = sum, `ColumnError` on a miss). No screen.
- [x] T2 — Options: `to-pie-option.ts` (radius from `innerRadius`, labels outside when no legend, item tooltip with `valueFmt`, palette/`seriesColors`, aria) and `to-funnel-option.ts` (`sort: 'none'`, inside labels, `gap`, aria); register `PieChart`/`FunnelChart` in `echart.tsx`; extend `describeChart` for a share chart. Unit tests on option shape, legend gating, fmt validation, empty model.
- [x] T3 — Components: `pie-chart.tsx` (`legend` default true, `legendTarget` from category) and `funnel-chart.tsx` (default false); register both in `markdown-page.tsx`; colocated stories + MDX (empty, all-dropped, single slice, long names, donut, legend on/off, cross-filter play) using `FakeDuckDb`/`withQueryData`.
- [x] T4 — Demo and docs: pie on `pages/orders-dashboard.md` over `data/channels.csv`, funnel over the new `data/checkout-stages.csv`, and the sessions-by-channel bar as the channel clause's consumer; `docs/pages/components/{pie-chart,funnel-chart}.md` + MDX; e2e-browser coverage in `charts.spec.ts` and a legend-toggle case in `chart-selections.spec.ts`; `playwright-cli` pass at 1440×900 and 375×812, light and dark.
- [ ] T5 — Close: full `pnpm gate`, demo run by the agent on `bin/biac dev` and `bin/biac build` + `bin/biac preview`, `maintainer/backlog.md` row → shipped, `maintainer/research/widget-catalog.md` rows `<PieChart>`/`<FunnelChart>` → `SL-080`, delete this PRD.

## Out of scope

- Slice/segment click cross-filter (`use-point-select.ts` datum key) — a later interaction slice.
- `pct`/`pctFmt`, `align`, `labelPosition`, `gap` on the funnel — polish after the demo shows a need.
- Metric mode, `tooltip_fields`, `echarts_options` escape hatches — not part of this milestone.
