---
title: Combo chart
icon: chart-column
sidebar_position: 318
keywords:
  [
    combo,
    bar,
    line,
    area,
    scatter,
    dual axis,
    second axis,
    measures,
    ComboChart,
  ]
---

# Combo chart

`<ComboChart>` draws several measures of mixed mark types against one shared `x` from a ` ```sql ` fence named by `data`. `x` names the shared period and `measures` lists the result column each mark paints, the mark itself (`bar`, `line`, `area` or `scatter`) and the value axis it reads. A combo answers "how do these measures move together, when they are not the same unit?"; for one measure as bars, use a [Bar chart](/components/bar-chart), and for one measure as a line, a [Line chart](/components/line-chart).

There is no `y` and no `series`: the chart draws exactly the measures declared, one series per measure in measure order, and groups by nothing. The fence owns the SQL and the order, so a missing point in one measure is a gap in its line and never a zero.

A `bar` measure needs discrete slots, so a combo that draws one reads a numeric `x` as a band — one group per distinct value — while line, area and scatter marks alone keep it continuous, the way a line chart does. `area` is a filled line and `scatter` draws its points without a connecting line; a `line` point is drawn on its own whenever its neighbours are missing.

Each measure reads the left value axis unless it declares `axis="y2"`, which puts it on a second axis on the right, with its own ticks, its own range and its own grid gutter. An axis takes the `fmt` of the first measure declared on it, so every tick on one axis reads one unit; the tooltip formats each row by its own measure's `fmt` regardless of the axis. `yTitle` and `y2Title` name the two axes.

The legend is on by default when more than one measure is declared, and `legend={false}` hides it. With `select="crossfilter"` a reader clicks a bar or a point to select its period, shift-clicks to add more, or drags across periods to select a stretch of `x`; the selection is a filter named after `x`, so it narrows every widget whose `filters` name that column. The legend toggles marks locally and publishes no clause, because no `series` column is bound. A reload starts the page with no selection.

The examples on this page read these queries. A widget names a query by the name after ` ```sql `, so `data="…"` below is always one of these names.

`quarterly_margin`:

```sql quarterly_margin echo
select quarter, revenue, margin
from quarters
order by quarter
```

`quarter_totals`:

```sql quarter_totals echo
select quarter, revenue
from quarters
order by quarter
```

## Examples

### Bars and a line

`measures` declares one entry per measure: revenue as bars on the left axis, the margin as a line on `y2` with its own right axis and its own percentage ticks. The legend names both.

```mdx echo
<ComboChart
  data="quarterly_margin"
  x="quarter"
  measures={[
    { y: "revenue", mark: "bar", fmt: "usd0" },
    { y: "margin", mark: "line", axis: "y2", fmt: "pct0" },
  ]}
/>
```

### A filled line

An `area` measure paints the engine's line with a fill under it.

```mdx echo
<ComboChart
  data="quarterly_margin"
  x="quarter"
  measures={[{ y: "revenue", mark: "area" }]}
/>
```

### Points without a line

A `scatter` measure draws its points but connects none of them.

```mdx echo
<ComboChart
  data="quarterly_margin"
  x="quarter"
  measures={[{ y: "revenue", mark: "scatter" }]}
/>
```

### Formats

Each axis takes the `fmt` of the first measure on it with a [format code](/components/value#format-codes), and each tooltip row keeps its own measure's format — dollars on the left, a percentage on the right.

```mdx echo
<ComboChart
  data="quarterly_margin"
  x="quarter"
  measures={[
    { y: "revenue", mark: "bar", fmt: "usd0k" },
    { y: "margin", mark: "line", axis: "y2", fmt: "pct0" },
  ]}
/>
```

### Axis titles

`xTitle`, `yTitle` and `y2Title` name each axis, so two units never share a tick without a word saying which is which.

```mdx echo
<ComboChart
  data="quarterly_margin"
  x="quarter"
  measures={[
    { y: "revenue", mark: "bar", fmt: "usd0k" },
    { y: "margin", mark: "line", axis: "y2", fmt: "pct0" },
  ]}
  xTitle="Quarter"
  yTitle="Revenue"
  y2Title="Margin"
/>
```

### Narrow with a filter

`filters` names the page filters whose selections narrow the chart's query. A filter narrows on its `valueColumn`, so the query must return a column of that name. Pick a quarter below and both marks keep that one period; clear it and every quarter returns.

```mdx echo
<MultiSelect
  id="quarter"
  data="quarter_totals"
  valueColumn="quarter"
  title="Quarter"
/>

<ComboChart
  data="quarterly_margin"
  x="quarter"
  measures={[
    { y: "revenue", mark: "bar", fmt: "usd0k" },
    { y: "margin", mark: "line", axis: "y2", fmt: "pct0" },
  ]}
  filters="quarter"
/>
```

`filters` also takes a list, `filters={["quarter", "region"]}`, and every listed filter narrows the query.

## Cross-filtering

`select="crossfilter"` lets a reader select on the combo: click a bar or a point, shift-click to add more, or drag across the plot to select a stretch of periods. The selection is a filter named after `x`, so it narrows every widget whose `filters` name that column. Click a quarter in the chart and the table below shows only that quarter; click the selected mark again to clear it. The publishing chart keeps all its points. The selection is session state — a reload starts with every quarter on.

```mdx echo
<ComboChart
  data="quarterly_margin"
  x="quarter"
  measures={[
    { y: "revenue", mark: "bar", fmt: "usd0k" },
    { y: "margin", mark: "line", axis: "y2", fmt: "pct0" },
  ]}
  filters="quarter"
  select="crossfilter"
/>

<Table data="quarter_totals" filters="quarter" />
```

### Reference marks

A target line, a band or a point draws inside a combo chart too; `axis="y2"` puts a line on the right axis, labelled in that axis’s format. Each tag is documented on the [line chart page](/components/line-chart#reference-marks).

```mdx echo
<ComboChart
  data="quarterly_margin"
  x="quarter"
  measures={[
    { y: "revenue", mark: "bar", fmt: "usd0" },
    { y: "margin", mark: "line", axis: "y2", fmt: "pct0" },
  ]}
>
  <ReferenceLine y={0.9} axis="y2" label="Margin ceiling" />
</ComboChart>
```

## Props

| Prop       | Type                  | Default                           | What it does                                                       |
| ---------- | --------------------- | --------------------------------- | ------------------------------------------------------------------ |
| `data`     | string                | required                          | The name of a ` ```sql ` fence on the page                         |
| `x`        | string                | required                          | The shared period column                                           |
| `measures` | array                 | required                          | One entry per measure: `{ y, mark, axis?, fmt? }`                  |
| `legend`   | boolean               | `true` with more than one measure | Show the legend                                                    |
| `xFmt`     | string                | the axis's own                    | A [format code](/components/value#format-codes) for the `x` labels |
| `xTitle`   | string                | none                              | The `x` axis name                                                  |
| `yTitle`   | string                | none                              | The left value axis name                                           |
| `y2Title`  | string                | none                              | The right value axis name                                          |
| `title`    | string                | none                              | The chart's heading                                                |
| `subtitle` | string                | none                              | A line under the title                                             |
| `height`   | number                | `300`                             | The chart's height in pixels                                       |
| `renderer` | `"canvas"` or `"svg"` | `"canvas"`                        | How the chart is drawn                                             |
| `filters`  | string or string\[\]  | none                              | Page filter ids whose selections narrow the query                  |
| `select`   | `"crossfilter"`       | none                              | Publish point clicks and brushes as clauses into the `x` column    |

Each `measures` entry declares:

| Field  | Type                                     | Default     | What it does                                                                                                                          |
| ------ | ---------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `y`    | string                                   | required    | The numeric result column this measure reads                                                                                          |
| `mark` | `"bar"`, `"line"`, `"area"`, `"scatter"` | required    | The mark this measure paints                                                                                                          |
| `axis` | `"y1"` or `"y2"`                         | `"y1"`      | The value axis this measure reads; `y2` is the right axis                                                                             |
| `fmt`  | string                                   | auto-scaled | A [format code](/components/value#format-codes) for this measure's tooltip row, and its axis' ticks when it is the first on that axis |

## Errors

A mistake in a combo's markup shows as a message where the chart would be, and the rest of the page still renders. The message names the query and what is wrong: a `data` that names no fence on the page, an `x` or a measure's `y` the query does not return (with the columns it does return), or a format code the column cannot take. A query that returns no rows shows "0 rows" in the chart's place, at the chart's height.
