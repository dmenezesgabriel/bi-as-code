---
title: Polar chart
icon: gauge
sidebar_position: 315
keywords: [polar, radial, ring, angle, stack, PolarChart]
---

# Polar chart

`<PolarChart>` draws one measure per named angle, as a bar on a ring, from a ` ```sql ` fence named by `data`. `category` names the column whose values become the angles and `value` the numeric column read as each bar's radius. A polar answers "how does this measure break down around these angles, and how does that breakdown split between series?"; for the same rows read as one shape, use a [Radar chart](/components/radar-chart), and for the same measures side by side as straight bars, use a [Bar chart](/components/bar-chart).

The chart issues no query of its own and does not add up: it draws the rows the fence returns — one row per angle when `series` is unbound, one per angle and series otherwise. The angles appear in the order the query returns them, so the fence's `order by` is the angle order. The ring's radius is the value itself, so the radius axis prints no ticks or numbers.

`series` names a second column and draws one bar series per distinct value in it, with the legend on — a channel's checkout stages read as one ring segment per stage, split into each channel's share. Stacked is the default, so each angle's segments add up to its total; `stack={false}` draws every channel's bar side by side at the angle, so a series' own height stays readable. Without `series` the measure draws one bar series named after the `value` column, and the legend is off.

An angle name longer than a line wraps onto a second line and is elided past 20 characters, so two long names cannot collide; a single word too wide for a line is elided. Past eight angles the names turn 45° to clear their neighbours, and past ten they step down to a smaller font.

Every bar reads the same model: a cell the query does not return reads `0`, and so does a cell that is not a finite non-negative number — a radius has no negative direction. Two rows for the same angle and series draw the last row's value. A row with no category is left out — it has no angle to land on — and when the query returns no rows the chart shows "0 rows".

The examples on this page read these queries. A widget names a query by the name after ` ```sql `, so `data="…"` below is always one of these names.

`stage_totals`:

```sql stage_totals echo
select stage, sum(sessions) as sessions
from checkout
group by stage
order by min(stage_order)
```

`channel_flow`:

```sql channel_flow echo
select channel, stage, sessions
from checkout
order by channel, stage_order
```

`channel_totals`:

```sql channel_totals echo
select channel, sum(sessions) as sessions
from checkout
group by channel
order by sessions desc
```

## Examples

### A ring from a query

`data`, `category` and `value` are all a polar needs. Each bar is drawn at its angle with no legend, and hovering one reads its angle and measure.

```mdx echo
<PolarChart data="stage_totals" category="stage" value="sessions" />
```

### One bar series per channel

`series="channel"` draws one bar series per channel, stacked at each angle by default — each angle's segments add to that stage's total — and shows the legend. Toggling a legend entry hides that channel.

```mdx echo
<PolarChart
  data="channel_flow"
  category="stage"
  value="sessions"
  series="channel"
/>
```

### Side by side

`stack={false}` draws each channel's bar beside the others at every angle instead of stacking them, so each channel's own height is read directly.

```mdx echo
<PolarChart
  data="channel_flow"
  category="stage"
  value="sessions"
  series="channel"
  stack={false}
/>
```

### Value format

`valueFmt` formats the measure the tooltip reads with a [format code](/components/value#format-codes). The tooltip names the hovered bar's channel, then its angle and formatted measure.

```mdx echo
<PolarChart
  data="channel_flow"
  category="stage"
  value="sessions"
  series="channel"
  valueFmt="num0"
/>
```

### Bar colours

`seriesColors` repaints the bar series it names; every other series keeps the theme's categorical palette, in the query's order.

```mdx echo
<PolarChart
  data="channel_flow"
  category="stage"
  value="sessions"
  series="channel"
  seriesColors={{ Marketplace: "#d55e00" }}
/>
```

### Narrow with a filter

`filters` names the page filters whose selections narrow the chart's query. A filter narrows on its `valueColumn`, so the query must return a column of that name. Pick a channel below and the ring keeps that one series; clear it and every channel returns.

```mdx echo
<MultiSelect
  id="channel"
  data="channel_totals"
  valueColumn="channel"
  title="Channel"
  multiple
/>

<PolarChart
  data="channel_flow"
  category="stage"
  value="sessions"
  series="channel"
  filters="channel"
/>
```

`filters` also takes a list, `filters={["stage", "channel"]}`, and every listed filter narrows the query.

## Cross-filtering

`select="crossfilter"` turns the legend into a selection, so `series` must be bound: toggling a bar series publishes the remaining names as a clause into the `series` column's selection, and every widget on the page that lists that column in `filters` re-queries. The toggled series hides in the polar too, and toggling it back clears the clause and restores the page. The selection is session state — a reload starts with every series on.

```mdx echo
<PolarChart
  data="channel_flow"
  category="stage"
  value="sessions"
  series="channel"
  filters="channel"
  select="crossfilter"
/>

<Table data="channel_flow" filters="channel" />
```

## Props

| Prop           | Type                  | Default       | What it does                                                             |
| -------------- | --------------------- | ------------- | ------------------------------------------------------------------------ |
| `data`         | string                | required      | The name of a ` ```sql ` fence on the page                               |
| `category`     | string                | required      | The column whose values become the angles                                |
| `value`        | string                | required      | The numeric column read as each bar's radius                             |
| `series`       | string                | none          | The column whose values each draw one bar series, and the legend's names |
| `stack`        | boolean               | `true`        | Stack the series at every angle; `false` draws them side by side         |
| `valueFmt`     | string                | auto-scaled   | A [format code](/components/value#format-codes) for the tooltip          |
| `seriesColors` | record                | none          | Colours per series name                                                  |
| `legend`       | boolean               | with `series` | Show the legend; on by default exactly when `series` is bound            |
| `title`        | string                | none          | The chart's heading                                                      |
| `subtitle`     | string                | none          | A line under the title                                                   |
| `height`       | number                | `300`         | The chart's height in pixels                                             |
| `renderer`     | `"canvas"` or `"svg"` | `"canvas"`    | How the chart is drawn                                                   |
| `filters`      | string or string\[\]  | none          | Page filter ids whose selections narrow the query                        |
| `select`       | `"crossfilter"`       | none          | Publish legend toggles as series clauses                                 |

## Errors

A mistake in a polar's markup shows as a message where the chart would be, and the rest of the page still renders. The message names the query and what is wrong: a `data` that names no fence on the page, a `category`, `value` or `series` the query does not return (with the columns it does return), or a format code the column cannot take. A query that returns no rows shows "0 rows" in the chart's place, at the chart's height.
