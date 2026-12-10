---
title: Funnel chart
icon: filter
sidebar_position: 311
keywords: [funnel, stages, conversion, drop-off, FunnelChart]
---

# Funnel chart

`<FunnelChart>` draws an ordered sequence of stages from a ` ```sql ` fence named by `data`. `category` names the column whose values are the stage names and `value` the numeric column each stage's width is measured against. A funnel answers "where do people drop off in this sequence?"; for a split with no order, use a [Pie chart](/components/pie-chart).

The chart issues no query of its own and never re-sorts: the stages appear in the order the query returns them, so the fence's `order by` is the sequence. A row with no category, or no non-negative number in `value`, is left out, and when nothing is left the chart shows "0 rows".

The examples on this page read these queries. A widget names a query by the name after ` ```sql `, so `data="…"` below is always one of these names.

`checkout_funnel`:

```sql checkout_funnel echo
select stage, sum(sessions) as sessions
from checkout
group by stage
order by min(stage_order)
```

`one_stage`:

```sql one_stage echo
select 'Every session' as stage, sum(sessions) as sessions
from checkout
```

`direct_stages`:

```sql direct_stages echo
select stage || ' (direct)' as stage, sessions
from checkout
where channel = 'Direct'
order by stage_order
```

`stage_rows`:

```sql stage_rows echo
select channel, stage, sessions
from checkout
order by stage_order, channel
```

## Examples

### Stages from a query

`data`, `category` and `value` are all a funnel needs. Each stage's name and measure read inside it; hover a stage to read them again in a tooltip.

```mdx echo
<FunnelChart data="checkout_funnel" category="stage" value="sessions" />
```

### One stage

A query that returns a single row draws one full-width stage.

```mdx echo
<FunnelChart data="one_stage" category="stage" value="sessions" />
```

### Long stage names

Stage names sit inside the stages. A label wider than its stage is shortened with an ellipsis instead of spilling onto the page, where its white text would vanish, and a stage too narrow for more than a dot of its label gets none — hover the stage to read it.

```mdx echo
<FunnelChart data="direct_stages" category="stage" value="sessions" />
```

### Stage names in a legend

`legend={true}` moves the stage names into a legend row above the plot, for stages too narrow to hold their own labels. Each stage then carries only its measure inside, where the stage is wide enough.

```mdx echo
<FunnelChart data="checkout_funnel" category="stage" value="sessions" legend />
```

### Value format

`valueFmt` formats the measure on each stage's inside label and in the tooltip with a [format code](/components/value#format-codes).

```mdx echo
<FunnelChart
  data="checkout_funnel"
  category="stage"
  value="sessions"
  valueFmt="num0"
/>
```

### Stage colours

`seriesColors` repaints the stages it names; every other stage keeps the theme's categorical palette, in the query's order.

```mdx echo
<FunnelChart
  data="checkout_funnel"
  category="stage"
  value="sessions"
  seriesColors={{ "Added to cart": "#7c3aed" }}
/>
```

## Cross-filtering

`select="crossfilter"` publishes a stage toggle as a clause into the `category` column's selection when the legend is on, and every widget on the page that lists that column in `filters` re-queries. The publishing funnel keeps all its stages and toggling the stage back clears the clause. The selection is session state — a reload starts with every stage on.

```mdx echo
<FunnelChart
  data="checkout_funnel"
  category="stage"
  value="sessions"
  legend
  select="crossfilter"
/>

<Table data="stage_rows" filters="stage" />
```

## Props

| Prop           | Type                  | Default     | What it does                                                               |
| -------------- | --------------------- | ----------- | -------------------------------------------------------------------------- |
| `data`         | string                | required    | The name of a ` ```sql ` fence on the page                                 |
| `category`     | string                | required    | The column whose values are the stage names                                |
| `value`        | string                | required    | The numeric column each stage's width is measured against                  |
| `valueFmt`     | string                | auto-scaled | A [format code](/components/value#format-codes) for the labels and tooltip |
| `seriesColors` | record                | none        | Colours per stage name                                                     |
| `legend`       | boolean               | `false`     | Move the stage names into a legend                                         |
| `title`        | string                | none        | The chart's heading                                                        |
| `subtitle`     | string                | none        | A line under the title                                                     |
| `height`       | number                | `300`       | The chart's height in pixels                                               |
| `renderer`     | `"canvas"` or `"svg"` | `"canvas"`  | How the chart is drawn                                                     |
| `filters`      | string or string\[\]  | none        | Page filter ids whose selections narrow the query                          |
| `select`       | `"crossfilter"`       | none        | Publish legend toggles as category clauses                                 |

## Errors

A mistake in a funnel's markup shows as a message where the chart would be, and the rest of the page still renders. The message names the query and what is wrong: a `data` that names no fence on the page, a `category` or `value` the query does not return (with the columns it does return), or a format code the column cannot take. A query that returns no rows, or none with a non-negative number in `value`, shows "0 rows" in the chart's place, at the chart's height.
