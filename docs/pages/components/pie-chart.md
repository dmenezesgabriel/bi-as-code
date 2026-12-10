---
title: Pie chart
icon: chart-pie
sidebar_position: 310
keywords: [pie, donut, share, slice, PieChart]
---

# Pie chart

`<PieChart>` draws a category's share of a whole, one slice per row, from a ` ```sql ` fence named by `data`. `category` names the column whose values label the slices and `value` the numeric column that sizes them. A pie answers "how is this total split?"; for a measure per category side by side, use a [Bar chart](/components/bar-chart).

The chart issues no query of its own, and it does not add up. The query returns one row per slice, so it groups by `category`, and the slices appear in the order the query returns them. Duplicate categories are drawn as separate slices, a slice with no category or no non-negative number in `value` is left out, and when nothing is left the chart shows "0 rows".

The examples on this page read these queries. A widget names a query by the name after ` ```sql `, so `data="…"` below is always one of these names.

`species_count`:

```sql species_count echo
select species, count(*) as penguins
from penguins
group by species
order by penguins desc
```

`all_penguins`:

```sql all_penguins echo
select 'Every penguin' as colony, count(*) as penguins
from penguins
```

`species_mass`:

```sql species_mass echo
select species, sum(body_mass_g) as mass
from penguins
group by species
order by mass desc
```

`colonies`:

```sql colonies echo
select island || ' - ' || species as colony, count(*) as penguins
from penguins
group by island, species
order by penguins desc
```

`island_count`:

```sql island_count echo
select island, count(*) as penguins
from penguins
group by island
order by penguins desc
```

`species_rows`:

```sql species_rows echo
select species, island, bill_length_mm
from penguins
where bill_length_mm is not null
order by species, island
```

## Examples

### Shares from a query

`data`, `category` and `value` are all a pie needs. Hover a slice to read its category, its measure and its share of the whole.

```mdx echo
<PieChart data="species_count" category="species" value="penguins" />
```

### Donut

`innerRadius` sets the hole's radius in pixels, so the same block draws a donut. The chart's accessible name follows: a pie with a hole reads as a donut chart. Without it (or with `innerRadius={0}`) the slice reaches the centre.

```mdx echo
<PieChart
  data="species_count"
  category="species"
  value="penguins"
  innerRadius={55}
/>
```

### One category

A query that returns a single row draws a single slice — the whole ring, labelled by its legend entry.

```mdx echo
<PieChart data="all_penguins" category="colony" value="penguins" />
```

### Slice names in the legend

The legend carries the slice names by default, which keeps the ring clear and puts the names where a reader can toggle them under `select="crossfilter"`. `legend={false}` hides it and writes the names outside the ring instead.

```mdx echo
<PieChart
  data="species_count"
  category="species"
  value="penguins"
  legend={false}
/>
```

### Long names

With the legend off, the ring gives up a little of its outer radius for each character past eight in the longest name, so a long label never collides with the slices.

```mdx echo
<PieChart data="colonies" category="colony" value="penguins" legend={false} />
```

### Value format

`valueFmt` formats the measure in the tooltip with a [format code](/components/value#format-codes). A ring of large numbers reads as `1k`-style figures until the code asks for digits; the share of the whole is always a percentage.

```mdx echo
<PieChart data="species_mass" category="species" value="mass" valueFmt="num0" />
```

### Slice colours

`seriesColors` repaints the slices it names; every other slice keeps the theme's categorical palette, in the query's order.

```mdx echo
<PieChart
  data="species_count"
  category="species"
  value="penguins"
  seriesColors={{ Gentoo: "#7c3aed" }}
/>
```

### Narrow with a filter

`filters` names the page filters whose selections narrow the chart's query. A filter narrows on its `valueColumn`, so the query must return a column of that name. Pick an island below and the ring keeps that island's slices; clear it and every island returns.

```mdx echo
<MultiSelect
  id="island"
  data="island_count"
  valueColumn="island"
  title="Island"
  multiple
/>

<PieChart
  data="island_count"
  category="island"
  value="penguins"
  filters="island"
/>
```

`filters` also takes a list, `filters={["island", "species"]}`, and every listed filter narrows the query.

## Cross-filtering

`select="crossfilter"` turns the legend into a selection: toggling a slice publishes the remaining categories as a clause into the `category` column's selection, and every widget on the page that lists that column in `filters` re-queries. The toggled slice hides in the pie too, and toggling it back clears the clause and restores the page. The selection is session state — a reload starts with every slice on.

```mdx echo
<PieChart
  data="species_count"
  category="species"
  value="penguins"
  select="crossfilter"
/>

<Table data="species_rows" filters="species" />
```

## Props

| Prop           | Type                  | Default     | What it does                                                              |
| -------------- | --------------------- | ----------- | ------------------------------------------------------------------------- |
| `data`         | string                | required    | The name of a ` ```sql ` fence on the page                                |
| `category`     | string                | required    | The column whose values label the slices                                  |
| `value`        | string                | required    | The numeric column that sizes the slices                                  |
| `innerRadius`  | number                | `0`         | The hole's radius in pixels; `0` is a full pie                            |
| `valueFmt`     | string                | auto-scaled | A [format code](/components/value#format-codes) for the tooltip's measure |
| `seriesColors` | record                | none        | Colours per slice name                                                    |
| `legend`       | boolean               | `true`      | Show the slice names in a legend                                          |
| `title`        | string                | none        | The chart's heading                                                       |
| `subtitle`     | string                | none        | A line under the title                                                    |
| `height`       | number                | `300`       | The chart's height in pixels                                              |
| `renderer`     | `"canvas"` or `"svg"` | `"canvas"`  | How the chart is drawn                                                    |
| `filters`      | string or string\[\]  | none        | Page filter ids whose selections narrow the query                         |
| `select`       | `"crossfilter"`       | none        | Publish legend toggles as category clauses                                |

## Errors

A mistake in a pie's markup shows as a message where the chart would be, and the rest of the page still renders. The message names the query and what is wrong: a `data` that names no fence on the page, a `category` or `value` the query does not return (with the columns it does return), or a format code the column cannot take. A query that returns no rows, or none with a non-negative number in `value`, shows "0 rows" in the chart's place, at the chart's height.
