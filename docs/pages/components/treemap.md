---
title: Treemap
icon: layers
sidebar_position: 312
keywords: [treemap, rectangles, hierarchy, share, nesting, Treemap]
---

# Treemap

`<Treemap>` draws a category split as nested rectangles from a ` ```sql ` fence named by `data`. `category` names the column whose values are the rectangle names and `value` the numeric column each rectangle's area is measured against. A treemap answers "how does one total split across these categories, and how do they nest?"; for the same split as a circle, use a [Pie chart](/components/pie-chart).

The chart issues no query of its own and never re-sorts or zooms: the rectangles appear in the order the query returns them, so the fence's `order by` is the order. A row with no category, or no non-negative number in `value`, is left out, and when nothing is left the chart shows "0 rows".

`group` adds one parent level. Each rectangle then sits inside a band named by its group cell, and the band is sized by the sum of the rectangles under it. Bands keep the order their first row appears in, and a row with no group cell is left out — it has no band to sit in. A deeper hierarchy is not drawn.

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

### One level

`data`, `category` and `value` are all a treemap needs. Each rectangle is named in place; hover it to read its measure and its share of the total.

```mdx echo
<Treemap data="stage_totals" category="stage" value="sessions" />
```

### Grouped by a column

`group="channel"` adds the parent band above the rectangles, named and sized by the sum of its children — here each channel's stage traffic.

```mdx echo
<Treemap
  data="channel_flow"
  category="stage"
  value="sessions"
  group="channel"
/>
```

### Measure under the name

`labels` prints each rectangle's formatted measure under its name, where the rectangle is wide enough to hold it.

```mdx echo
<Treemap
  data="stage_totals"
  category="stage"
  value="sessions"
  valueFmt="num0"
  labels
/>
```

### Value format

`valueFmt` formats the measure in the label and in the tooltip with a [format code](/components/value#format-codes). The tooltip also reads the rectangle's share of the rectangles' total.

```mdx echo
<Treemap
  data="stage_totals"
  category="stage"
  value="sessions"
  valueFmt="num0"
/>
```

### Rectangle colours

`seriesColors` repaints the rectangles it names; every other rectangle keeps the theme's categorical palette, in the query's order.

```mdx echo
<Treemap
  data="channel_flow"
  category="stage"
  value="sessions"
  group="channel"
  seriesColors={{ Purchased: "#7c3aed" }}
/>
```

### Narrow with a filter

`filters` names the page filters whose selections narrow the chart's query. A filter narrows on its `valueColumn`, so the query must return a column of that name. Pick a channel below and the tree keeps that channel's band; clear it and every channel returns.

```mdx echo
<MultiSelect
  id="channel"
  data="channel_totals"
  valueColumn="channel"
  title="Channel"
  multiple
/>

<Treemap
  data="channel_flow"
  category="stage"
  value="sessions"
  group="channel"
  filters="channel"
/>
```

`filters` also takes a list, `filters={["channel", "stage"]}`, and every listed filter narrows the query.

## Props

| Prop           | Type                  | Default     | What it does                                                               |
| -------------- | --------------------- | ----------- | -------------------------------------------------------------------------- |
| `data`         | string                | required    | The name of a ` ```sql ` fence on the page                                 |
| `category`     | string                | required    | The column whose values are the rectangle names                            |
| `value`        | string                | required    | The numeric column each rectangle's area is measured against               |
| `group`        | string                | none        | The column naming one parent band above the rectangles                     |
| `labels`       | boolean               | `false`     | Print each rectangle's formatted measure under its name                    |
| `valueFmt`     | string                | auto-scaled | A [format code](/components/value#format-codes) for the labels and tooltip |
| `seriesColors` | record                | none        | Colours per rectangle name                                                 |
| `title`        | string                | none        | The chart's heading                                                        |
| `subtitle`     | string                | none        | A line under the title                                                     |
| `height`       | number                | `300`       | The chart's height in pixels                                               |
| `renderer`     | `"canvas"` or `"svg"` | `"canvas"`  | How the chart is drawn                                                     |
| `filters`      | string or string\[\]  | none        | Page filter ids whose selections narrow the query                          |

## Errors

A mistake in a treemap's markup shows as a message where the chart would be, and the rest of the page still renders. The message names the query and what is wrong: a `data` that names no fence on the page, a `category`, `value` or `group` the query does not return (with the columns it does return), or a format code the column cannot take. A query that returns no rows, or none with a non-negative number in `value`, shows "0 rows" in the chart's place, at the chart's height.
