---
title: Calendar heatmap
icon: calendar
sidebar_position: 319
keywords:
  [
    calendar,
    calendar heatmap,
    contribution graph,
    activity chart,
    daily,
    date,
    CalendarHeatmap,
  ]
---

# Calendar heatmap

`<CalendarHeatmap>` draws one cell per day from a ` ```sql ` fence named by `data`: `date` names the column that places each cell, `value` the numeric column that colours it. A calendar shows how a measure moves day by day across a year — a contribution graph; for the same days as a line, use a [Line chart](/components/line-chart).

The chart issues no query of its own. The query returns one row per day, so it groups by the date column and orders by it. A day the query does not return leaves its cell blank, a day it returns twice keeps the last row, and a row whose date is not a real day or whose value is not a number does not draw. Weeks run Sunday to Saturday.

Each distinct year in the result gets its own calendar, stacked top to bottom, and `height` splits across them — a query spanning two years wants roughly twice the height of one. Blank cells are transparent, so the grid reads the same on the page and inside a [card](/pages/markdown-pages).

The examples on this page read these queries. A widget names a query by the name after ` ```sql `, so `data="…"` below is always one of these names.

`daily_rain`:

```sql daily_rain echo
select date, precipitation
from weather
where year(date) = 2015
order by date
```

`two_years_rain`:

```sql two_years_rain echo
select date, precipitation
from weather
where year(date) in (2014, 2015)
order by date
```

`daily_kinds`:

```sql daily_kinds echo
select date, weather, temp_max
from weather
where year(date) = 2015
order by date
```

`weather_kinds`:

```sql weather_kinds echo
select distinct weather
from weather
order by weather
```

## Examples

### Days from a query

`data`, `date` and `value` are all a calendar needs. The strip under the grid maps colour to value, from the quietest day to the busiest. Hover a day to read its date and its value.

```mdx echo
<CalendarHeatmap data="daily_rain" date="date" value="precipitation" />
```

### More than one year

A result spanning two years draws two calendars, one under the other. `height` splits between them, so give a two-year chart enough room.

```mdx echo
<CalendarHeatmap
  data="two_years_rain"
  date="date"
  value="precipitation"
  height={300}
/>
```

### Value format

`valueFmt` formats the value in the tooltip and at the ends of the colour strip with a [format code](/components/value#format-codes).

```mdx echo
<CalendarHeatmap
  data="daily_rain"
  date="date"
  value="precipitation"
  valueFmt="num1"
/>
```

### Colour scale

`colorScale` sets the colours the cells run through. One CSS colour becomes a ramp that clears WCAG's 3:1 graphical floor at both ends: on a light surface from a visible tint of it to the colour (or a darker version, when the colour sits too close to the page surface to grade), on a dark one from the colour to a lighter version. The page background stays the empty state, so a cell with data never reads as an empty one.

```mdx echo
<CalendarHeatmap
  data="daily_rain"
  date="date"
  value="precipitation"
  colorScale="#0369a1"
/>
```

### Title and subtitle

`title` heads the chart and `subtitle` sits under it, both above the calendar.

```mdx echo
<CalendarHeatmap
  data="daily_rain"
  date="date"
  value="precipitation"
  title="Rain, 2015"
  subtitle="Seattle, mm per day"
/>
```

### Without the colour strip

`legend={false}` hides the colour strip under the calendar; the tooltip still reads each day's value.

```mdx echo
<CalendarHeatmap
  data="daily_rain"
  date="date"
  value="precipitation"
  legend={false}
/>
```

### Height

`height` sets the chart's height in pixels, the years splitting it between them. The width always fills the column.

```mdx echo
<CalendarHeatmap
  data="daily_rain"
  date="date"
  value="precipitation"
  height={220}
/>
```

### SVG renderer

`renderer="svg"` draws the chart as SVG instead of on a canvas, which keeps it sharp when zoomed or printed.

```mdx echo
<CalendarHeatmap
  data="daily_rain"
  date="date"
  value="precipitation"
  renderer="svg"
/>
```

### Narrow with a filter

`filters` names the page filters whose selections narrow the chart's query. A filter narrows on its `valueColumn`, so the query must return a column of that name. Pick a weather kind below and the calendar keeps only those days; clear it and every day returns.

```mdx echo
<Dropdown
  id="weather"
  data="weather_kinds"
  valueColumn="weather"
  title="Weather"
/>

<CalendarHeatmap
  data="daily_kinds"
  date="date"
  value="temp_max"
  filters="weather"
/>
```

`filters` also takes a list, `filters={["weather", "season"]}`, and every listed filter narrows the query.

## Props

| Prop         | Type                  | Default                  | What it does                                                                                   |
| ------------ | --------------------- | ------------------------ | ---------------------------------------------------------------------------------------------- |
| `data`       | string                | required                 | The name of a ` ```sql ` fence on the page                                                     |
| `date`       | string                | required                 | The column whose values place each day                                                         |
| `value`      | string                | required                 | The numeric column that colours each day                                                       |
| `valueFmt`   | string                | auto-scaled number       | A [format code](/components/value#format-codes) for the values and the strip                   |
| `colorScale` | string or string\[\]  | the theme's scale colour | One colour to ramp from a visible tint to (or a darker version), or the colours to run through |
| `title`      | string                | none                     | The chart's heading                                                                            |
| `subtitle`   | string                | none                     | A line under the title                                                                         |
| `legend`     | boolean               | `true`                   | Show the colour strip                                                                          |
| `height`     | number                | `170`                    | The chart's height in pixels, split across the years                                           |
| `renderer`   | `"canvas"` or `"svg"` | `"canvas"`               | How the chart is drawn                                                                         |
| `filters`    | string or string\[\]  | none                     | Page filter ids whose selections narrow the query                                              |

## Errors

A mistake in a calendar's markup shows as a message where the chart would be, and the rest of the page still renders. The message names the query and what is wrong: a `data` that names no fence on the page, a `date` or `value` the query does not return (with the columns it does return), or a format code the column cannot take. A query that returns no rows, or none with a real day and a number in `value`, shows "0 rows" in the chart's place, at the chart's height.
