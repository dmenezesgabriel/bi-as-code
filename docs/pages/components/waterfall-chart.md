---
title: Waterfall chart
icon: chart-bar
sidebar_position: 317
keywords:
  [waterfall, bridge, running total, increase, decrease, total, WaterfallChart]
---

# Waterfall chart

`<WaterfallChart>` draws a bridge — a running total that each bar moves up or down, closed by the figure it lands on — from a ` ```sql ` fence named by `data`. `x` names the bar labels and `y` the amount each bar contributes. A waterfall answers "how did this measure get from its opening figure to its closing one, and which moves did the work?"; for the same rows as one shape, use a [Bar chart](/components/bar-chart).

The chart issues no query of its own: the fence owns the SQL and the order, so one bar per row in the query's order and the fence's `order by` is the bar order. The chart computes the running total it needs and never re-queries.

Every row is a change against the running total unless it is marked as a total.

- A `barType` column whose cell reads `total` or `subtotal`, in any case, marks the row as a total.
- A `totals` list of bar labels marks those rows by name, for a query with no marker column.
- `totals` is checked against the rows before anything draws: a label that matches no row throws and names the labels the rows do carry, so a typo cannot silently turn a total into a change.

A total bar stands on its own: it spans zero to its value and resets the running total to it, so a bridge can open and close with a total and read honestly even when it crosses zero. A total row with no finite value takes the running total, so an "End" row needs no value of its own.

Unless the last row is already a total, the chart appends a closing total labelled `totalLabel` (default `Total`) whose value is the last running total — a bar the query never returned. `total={false}` suppresses it.

A change whose `y` is not finite draws no bar: a bar at zero would claim "no change", which a missing value does not mean. A row with no `x` is left out — it has no label to sit under. When the query returns no rows the chart shows "0 rows".

Each bar paints one of three kinds: a rise paints `--positive`, a fall `--negative` and a total the first palette colour. `seriesColors` repaints them by the labels the key row reads — `Increase`, `Decrease` and `Total`. The bars are drawn as one custom series, so the engine's own legend has no entries for them; instead a text key row under the plot names the kinds the bridge actually contains, in Increase / Decrease / Total order, with swatches from the same colours.

`labels` (default on) prints each bar's value at its free end — above a rise or a total, below a fall — and hides a label whose own slot is too narrow, so a label never overlaps its neighbour while the shorter ones keep their numbers. Every bar is named at any width: the axis wraps a long stage onto two lines, and turns the names bottom-up when even wrapped they cannot fit. `connectors` (default on) draws a faint guide from each bar's end to the next bar's start. `yFmt` formats the axis ticks, the value labels and every tooltip figure.

Hovering a bar reads the kind in words (Increase, Decrease or Total, with "computed" on the closing bar the chart added), the change with its sign, and the running total after the bar.

The examples on this page read this query. A widget names a query by the name after ` ```sql `, so `data="…"` below is always one of these names.

`revenue_bridge`:

```sql revenue_bridge echo
select stage, amount, kind
from bridge
order by bridge_order
```

## Examples

### A bridge from a query

`data`, `x` and `y` are all a waterfall needs. `barType="kind"` marks the opening `total`, every other row is a change against it, and the chart closes the bridge with a bar of its own labelled `Q2 revenue`.

```mdx echo
<WaterfallChart
  data="revenue_bridge"
  x="stage"
  y="amount"
  barType="kind"
  totalLabel="Q2 revenue"
/>
```

### Without value labels

`labels={false}` drops the value labels and leaves the bars and connectors, for a dense bridge where the axis is enough.

```mdx echo
<WaterfallChart
  data="revenue_bridge"
  x="stage"
  y="amount"
  barType="kind"
  totalLabel="Q2 revenue"
  labels={false}
/>
```

### Without connectors

`connectors={false}` leaves the bars alone, without the guide from one bar's end to the next.

```mdx echo
<WaterfallChart
  data="revenue_bridge"
  x="stage"
  y="amount"
  barType="kind"
  totalLabel="Q2 revenue"
  connectors={false}
/>
```

### Kind colours

`seriesColors` repaints the kinds by the label they read — `Increase`, `Decrease` and `Total` — in the plot and in the key row below it.

```mdx echo
<WaterfallChart
  data="revenue_bridge"
  x="stage"
  y="amount"
  barType="kind"
  totalLabel="Q2 revenue"
  seriesColors={{ Increase: "#0f766e", Decrease: "#b42318", Total: "#475569" }}
/>
```

### Totals by name

When the query has no marker column, `totals` names the bars that stand on their own. `Q1 revenue` spans zero to its figure and the moves thread from it; the chart still appends its closing total.

```mdx echo
<WaterfallChart
  data="revenue_bridge"
  x="stage"
  y="amount"
  totals={["Q1 revenue"]}
  totalLabel="Q2 revenue"
/>
```

### Formats

`yFmt` formats the value axis, the labels on the bars and the tooltip's figures with a [format code](/components/value#format-codes).

```mdx echo
<WaterfallChart
  data="revenue_bridge"
  x="stage"
  y="amount"
  barType="kind"
  totalLabel="Q2 revenue"
  yFmt="num0k"
/>
```

## Props

| Prop           | Type                  | Default        | What it does                                                              |
| -------------- | --------------------- | -------------- | ------------------------------------------------------------------------- |
| `data`         | string                | required       | The name of a ` ```sql ` fence on the page                                |
| `x`            | string                | required       | The column whose values label the bars                                    |
| `y`            | string                | required       | The numeric column each bar reads: a change, or a total's absolute figure |
| `barType`      | string                | none           | A column whose `total`/`subtotal` cells mark that row as a total          |
| `totals`       | string\[\]            | none           | Bar labels that stand on their own, for a query with no marker column     |
| `total`        | boolean               | `true`         | Append a closing total when the last row is not already one               |
| `totalLabel`   | string                | `Total`        | The label of the closing total the chart appends                          |
| `labels`       | boolean               | `true`         | Print each bar's value at its free end                                    |
| `connectors`   | boolean               | `true`         | Draw the guide from each bar's end to the next bar                        |
| `seriesColors` | record                | the tokens     | Colours keyed `Increase`, `Decrease`, `Total`                             |
| `xFmt`         | string                | the axis's own | A [format code](/components/value#format-codes) for the bar labels        |
| `yFmt`         | string                | auto-scaled    | A format code for the axis, the labels and the tooltip                    |
| `title`        | string                | none           | The chart's heading                                                       |
| `subtitle`     | string                | none           | A line under the title                                                    |
| `xTitle`       | string                | none           | The `x` axis name                                                         |
| `yTitle`       | string                | none           | The value axis name                                                       |
| `height`       | number                | `300`          | The chart's height in pixels                                              |
| `renderer`     | `"canvas"` or `"svg"` | `"canvas"`     | How the chart is drawn                                                    |
| `filters`      | string or string\[\]  | none           | Page filter ids whose selections narrow the query                         |

## Errors

A mistake in a waterfall's markup shows as a message where the chart would be, and the rest of the page still renders. The message names the query and what is wrong: a `data` that names no fence on the page, an `x`, `y` or `barType` the query does not return (with the columns it does return), a `totals` label that matches no row (with the labels the rows carry), or a format code the column cannot take. A query that returns no rows shows "0 rows" in the chart's place, at the chart's height.
