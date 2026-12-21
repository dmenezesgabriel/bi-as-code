---
title: DimensionGrid
icon: table
sidebar_position: 511
keywords:
  [dimension grid, dimension, grid, facet, filter, group by, DimensionGrid]
---

# DimensionGrid

`<DimensionGrid>` groups a query by chosen dimensions and shows each dimension as a column of its top values, each with its measure and a bar scaled to that column's top. Picking values in a column narrows the page, the other columns and every widget that names the grid's `id` in `filters`. It is a page filter, so its picks live in the URL and a reload or a shared link opens the page with them.

The examples on this page read this query. A widget names a query by the name after ` ```sql `, so `data="…"` below is this name.

`species_island_sex`:

```sql species_island_sex echo
select species, island, sex, count(*) as penguins
from penguins
group by all
```

Every filter on a page shares its URL, so each example below gives its filter its own `id`.

## Examples

### Group a query by its dimensions

`data` names the query the grid aggregates over. With nothing picked, the query's rows name the dimensions: its text columns, five at most, in result order. Each row is one value with its measure beside it — `count(*)` unless the page names a `metric` — and a bar scaled to the column's own top value, so two columns with different units never share a scale.

```mdx echo
<DimensionGrid id="grid_grouped" data="species_island_sex" />
```

### Narrow a widget

`id` names the filter, and a widget lists that name in `filters` to be narrowed by the picks. The table below keeps the rows whose island, species or sex a pick names.

```mdx echo
<DimensionGrid id="grid_species" data="species_island_sex" />

<Table data="species_island_sex" filters="grid_species" />
```

### Pick and unpick a value

A click presses a value and re-queries the other columns under it; a second click releases it. The picked column keeps its own values — it excludes only its own picks — so a reader can pick a second value there. `Clear` above a column drops that column's picks, and the grid deletes its URL parameter once nothing is picked.

### Keep a pick outside the top values

`limit` is how many values a column lists, 10 by default. A picked value outside that count stays in its column below the top values, so it can always be unpicked.

```mdx echo
<DimensionGrid
  id="grid_limited"
  data="species_island_sex"
  metric="sum(penguins)"
  limit={2}
/>
```

### Pick one value per column

`multiple` defaults to true. With `multiple={false}` each column keeps a single pick: a second click replaces the first value.

```mdx echo
<DimensionGrid id="grid_single" data="species_island_sex" multiple={false} />
```

### Name the dimensions yourself

`dimensions` names the columns to group by, in the order the grid shows them. An authored name needs no text column in the result, but a pick compares to the column's own type, so a date or a number groups through a cast: `order_date::varchar as order_date`.

```mdx echo
<DimensionGrid
  id="grid_authored"
  data="species_island_sex"
  dimensions={["island", "species"]}
/>
```

### Measure with an aggregate

`metric` is the aggregate shown beside each value, `count(*)` by default; `sum(penguins)` or `count(distinct species)` go into the query as written. `fmt` formats it with a [format code](/components/value#format-codes). The expression is page-authored SQL, never URL input.

```mdx echo
<DimensionGrid
  id="grid_measured"
  data="species_island_sex"
  metric="sum(penguins)"
  fmt="num0"
/>
```

### The URL and a reload

The whole state is one URL parameter, `?grid_species={"island":["Dream"]}`, so a reload or a shared link restores every pick and the narrowed widgets. A dimension key the page no longer offers is dropped once the rows load, instead of breaking the page.

### The value a parameter reads

A filter's value is also readable with `{{params.<id>}}`, but a grid's value is a record of picks, not one SQL value: the token binds the JSON object, and comparing a column to it matches nothing. Consume the picks through `filters` instead, where every widget a query feeds already carries them.

## Props

### DimensionGrid

| Prop         | Type               | Default                                | What it does                                            |
| ------------ | ------------------ | -------------------------------------- | ------------------------------------------------------- |
| `id`         | string             | required                               | The page filter id a widget declares in `filters`       |
| `data`       | string             | required                               | The name of a ` ```sql ` fence the grid aggregates over |
| `dimensions` | string[]           | the fence's text columns, five at most | Which columns the grid groups by, in the order it shows |
| `metric`     | string             | `count(*)`                             | The aggregate expression shown beside each value        |
| `fmt`        | string             | none                                   | A [format code](/components/value#format-codes) for it  |
| `limit`      | number             | `10`                                   | How many values each column lists                       |
| `multiple`   | boolean            | `true`                                 | Whether a column keeps several picks                    |
| `filters`    | string \| string[] | none                                   | Filters that narrow the rows the grid aggregates over   |
| `title`      | string             | none                                   | The text above the grid                                 |
| `subtitle`   | string             | none                                   | The line under the title                                |

## Errors

A mistake shows in place of the grid, and the rest of the page still renders. The message names the query and what is wrong: a `data` that names no fence on the page, or the query's own error. A column whose own query fails says so inside that column and leaves the other columns standing. A fence whose rows offer no text column, and no authored `dimensions`, says it has no dimensions to group by; while a column's query is loading the column shows skeleton rows rather than an empty list.
