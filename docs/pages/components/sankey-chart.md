---
title: Sankey chart
icon: activity
sidebar_position: 313
keywords: [sankey, flow, links, nodes, source, target, SankeyChart]
---

# Sankey chart

`<SankeyChart>` draws flows between two sets of names from a ` ```sql ` fence named by `data`. `source` names the column a flow leaves, `target` the column it arrives at, and `value` the numeric column the flow's width is measured against. A sankey answers "where does this volume go from here to there?"; for one category's share of a whole, use a [Pie chart](/components/pie-chart).

The chart issues no query of its own and keeps the query's order: nodes appear in the order their rows do, and the fence's `group by` owns aggregation — two rows with the same endpoints draw two links. A row with no source or target, or no non-negative number in `value`, is left out, and when nothing is left the chart shows "0 rows".

Every edge is labelled with its flow, because an unlabelled flow cannot be read. Where two links converge and their labels would land on each other, the later label is dropped rather than painted over another — hover that edge to read its exact flow. Hovering a node reads the name and the flow through it; hovering an edge reads `source → target` and that edge's measure.

The examples on this page read these queries. A widget names a query by the name after ` ```sql `, so `data="…"` below is always one of these names.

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

### A flow between two columns

`data`, `source`, `target` and `value` are all a sankey needs. Channels sit in the left column and checkout stages in the right; each edge is a row and carries its measure.

```mdx echo
<SankeyChart
  data="channel_flow"
  source="channel"
  target="stage"
  value="sessions"
/>
```

### Value format

`valueFmt` formats the flow on every edge label and in the tooltip with a [format code](/components/value#format-codes).

```mdx echo
<SankeyChart
  data="channel_flow"
  source="channel"
  target="stage"
  value="sessions"
  valueFmt="num0"
/>
```

### Node colours

`seriesColors` repaints the nodes it names; every other node keeps the theme's categorical palette, in the query's order, and a link takes its source node's colour.

```mdx echo
<SankeyChart
  data="channel_flow"
  source="channel"
  target="stage"
  value="sessions"
  seriesColors={{ Marketplace: "#7c3aed" }}
/>
```

### Narrow with a filter

`filters` names the page filters whose selections narrow the chart's query. A filter narrows on its `valueColumn`, so the query must return a column of that name. Pick a channel below and the graph keeps that channel's edges; clear it and every channel returns.

```mdx echo
<MultiSelect
  id="channel"
  data="channel_totals"
  valueColumn="channel"
  title="Channel"
  multiple
/>

<SankeyChart
  data="channel_flow"
  source="channel"
  target="stage"
  value="sessions"
  filters="channel"
/>
```

`filters` also takes a list, `filters={["channel", "stage"]}`, and every listed filter narrows the query.

## Props

| Prop           | Type                  | Default     | What it does                                                               |
| -------------- | --------------------- | ----------- | -------------------------------------------------------------------------- |
| `data`         | string                | required    | The name of a ` ```sql ` fence on the page                                 |
| `source`       | string                | required    | The column a flow leaves                                                   |
| `target`       | string                | required    | The column a flow arrives at                                               |
| `value`        | string                | required    | The numeric column each flow's width is measured against                   |
| `valueFmt`     | string                | auto-scaled | A [format code](/components/value#format-codes) for the labels and tooltip |
| `seriesColors` | record                | none        | Colours per node name                                                      |
| `title`        | string                | none        | The chart's heading                                                        |
| `subtitle`     | string                | none        | A line under the title                                                     |
| `height`       | number                | `300`       | The chart's height in pixels                                               |
| `renderer`     | `"canvas"` or `"svg"` | `"canvas"`  | How the chart is drawn                                                     |
| `filters`      | string or string\[\]  | none        | Page filter ids whose selections narrow the query                          |

## Errors

A mistake in a sankey's markup shows as a message where the chart would be, and the rest of the page still renders. The message names the query and what is wrong: a `data` that names no fence on the page, a `source`, `target` or `value` the query does not return (with the columns it does return), or a format code the column cannot take. A query that returns no rows, or none with a non-negative number in `value`, shows "0 rows" in the chart's place, at the chart's height.
