---
title: Radar chart
icon: target
sidebar_position: 314
keywords: [radar, spider, radial, axes, shape, RadarChart]
---

# Radar chart

`<RadarChart>` draws one comparable measure across N named axes from a ` ```sql ` fence named by `data`. `category` names the column whose values become the axes and `value` the numeric column read on each axis. A radar answers "how does this one thing compare across these measures, and how does that shape differ between series?"; for the same measures side by side as bars, use a [Bar chart](/components/bar-chart).

The chart issues no query of its own and does not add up: it draws the rows the fence returns — one row per axis when `series` is unbound, one per axis and series otherwise. The axes appear in the order the query returns them, so the fence's `order by` is the axis order.

`series` names a second column and draws one polygon per distinct value in it, with the legend on — a channel's checkout stages read as one shape, and every polygon shares the same grid. Without `series` the measure draws a single polygon named after the `value` column, and the legend is off.

Every axis reads the same maximum, so a distance from the centre means the same thing on every axis. By default that maximum is the largest cell rounded up to a clean step, and `max` pins it. A cell the query does not return reads `0` on its axis, and so does a cell that is not a finite non-negative number: a radius has no negative direction, and a polygon needs a vertex at every axis. Two rows for the same axis and series draw the last row's value. A row with no category is left out — it has no axis to land on — and when the query returns no rows the chart shows "0 rows".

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

## Examples

### Shape from a query

`data`, `category` and `value` are all a radar needs. Each axis is named in place, and hovering the polygon lists its measure at every axis. An axis name longer than a line wraps onto a second line; a single word too wide for a line is elided.

```mdx echo
<RadarChart data="stage_totals" category="stage" value="sessions" />
```

### One polygon per series

`series="channel"` draws one polygon per channel on the same grid and shows the legend. Toggling a legend entry hides that polygon.

```mdx echo
<RadarChart
  data="channel_flow"
  category="stage"
  value="sessions"
  series="channel"
/>
```

### Circle grid

`shape="circle"` draws the grid as concentric rings instead of as a polygon web.

```mdx echo
<RadarChart
  data="channel_flow"
  category="stage"
  value="sessions"
  series="channel"
  shape="circle"
/>
```

### Open outlines

`fill={false}` leaves each polygon as an outline, so shapes that overlap stay readable.

```mdx echo
<RadarChart
  data="channel_flow"
  category="stage"
  value="sessions"
  series="channel"
  fill={false}
/>
```

### Values at the vertices

`showValues` prints each vertex's formatted measure beside it, where the grid has room.

```mdx echo
<RadarChart
  data="channel_flow"
  category="stage"
  value="sessions"
  series="channel"
  showValues
  valueFmt="num0"
/>
```

### Pinned maximum

`max={6000}` pins the one maximum every axis reads, so two charts of different scales sit on the same grid.

```mdx echo
<RadarChart
  data="channel_flow"
  category="stage"
  value="sessions"
  series="channel"
  max={6000}
/>
```

### Value format

`valueFmt` formats the measure in the vertex labels and in the tooltip with a [format code](/components/value#format-codes). The tooltip lists every axis, not only the one under the pointer.

```mdx echo
<RadarChart
  data="channel_flow"
  category="stage"
  value="sessions"
  series="channel"
  valueFmt="num0"
/>
```

### Polygon colours

`seriesColors` repaints the polygons it names; every other polygon keeps the theme's categorical palette, in the query's order.

```mdx echo
<RadarChart
  data="channel_flow"
  category="stage"
  value="sessions"
  series="channel"
  seriesColors={{ Marketplace: "#d55e00" }}
/>
```

### Narrow with a filter

`filters` names the page filters whose selections narrow the chart's query. A filter narrows on its `valueColumn`, so the query must return a column of that name. Pick a stage below and the grid keeps that axis; clear it and every axis returns.

```mdx echo
<MultiSelect
  id="stage"
  data="stage_totals"
  valueColumn="stage"
  title="Stage"
  multiple
/>

<RadarChart
  data="channel_flow"
  category="stage"
  value="sessions"
  series="channel"
  filters="stage"
/>
```

`filters` also takes a list, `filters={["stage", "channel"]}`, and every listed filter narrows the query.

## Cross-filtering

`select="crossfilter"` turns the legend into a selection, so `series` must be bound: toggling a polygon publishes the remaining names as a clause into the `series` column's selection, and every widget on the page that lists that column in `filters` re-queries. The toggled polygon hides in the radar too, and toggling it back clears the clause and restores the page. The selection is session state — a reload starts with every polygon on.

```mdx echo
<RadarChart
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

| Prop           | Type                   | Default       | What it does                                                           |
| -------------- | ---------------------- | ------------- | ---------------------------------------------------------------------- |
| `data`         | string                 | required      | The name of a ` ```sql ` fence on the page                             |
| `category`     | string                 | required      | The column whose values become the axes                                |
| `value`        | string                 | required      | The numeric column read on every axis                                  |
| `series`       | string                 | none          | The column whose values each draw one polygon, and the legend's names  |
| `max`          | number                 | auto-scaled   | The one maximum every axis reads                                       |
| `shape`        | `"polygon"`/`"circle"` | `"polygon"`   | The grid's polygon web or its concentric rings                         |
| `fill`         | boolean                | `true`        | Fill each polygon's area; `false` leaves outlines only                 |
| `showValues`   | boolean                | `false`       | Print each vertex's formatted measure beside it                        |
| `valueFmt`     | string                 | auto-scaled   | A [format code](/components/value#format-codes) for labels and tooltip |
| `seriesColors` | record                 | none          | Colours per series name                                                |
| `legend`       | boolean                | with `series` | Show the legend; on by default exactly when `series` is bound          |
| `title`        | string                 | none          | The chart's heading                                                    |
| `subtitle`     | string                 | none          | A line under the title                                                 |
| `height`       | number                 | `300`         | The chart's height in pixels                                           |
| `renderer`     | `"canvas"` or `"svg"`  | `"canvas"`    | How the chart is drawn                                                 |
| `filters`      | string or string\[\]   | none          | Page filter ids whose selections narrow the query                      |
| `select`       | `"crossfilter"`        | none          | Publish legend toggles as series clauses                               |

## Errors

A mistake in a radar's markup shows as a message where the chart would be, and the rest of the page still renders. The message names the query and what is wrong: a `data` that names no fence on the page, a `category`, `value` or `series` the query does not return (with the columns it does return), or a format code the column cannot take. A query that returns no rows shows "0 rows" in the chart's place, at the chart's height.
