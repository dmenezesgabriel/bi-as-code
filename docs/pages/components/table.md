---
title: Table
icon: table
sidebar_position: 301
keywords: [grid, data table, column, pager]
---

# Table

`<Table>` shows a query's rows as a sortable, paged table. Name a ` ```sql ` fence with `data`, and the table lists every column the query returns. Add `<Column>` children to choose the columns, their order, their headers and their number formats.

Sorting and paging run on the rows already loaded in the browser, so neither sends a new query.

The examples on this page read these queries. A widget names a query by the name after ` ```sql `, so `data="…"` below is always one of these names.

`species_by_island`:

```sql species_by_island echo
select species, island, sex, count(*) as penguins, avg(body_mass_g) as avg_body_mass_g
from penguins
where sex is not null
group by all
order by all
```

`island_share`:

```sql island_share echo
select island, count(*) as penguins, count(*) / sum(count(*)) over () as share
from penguins
group by island
order by penguins desc
```

`wettest_days`:

```sql wettest_days echo
select date, weather, precipitation as precipitation_mm
from weather
order by precipitation desc, date
limit 5
```

## Examples

### Every column

With no children, the table shows every column in query order. Headers are the column names in title case (`avg_body_mass_g` reads "Avg Body Mass G"), numbers are grouped with no decimals and sit right-aligned, and text sits left. Select a header to sort by it; select it again to reverse the order.

```mdx echo
<Table data="species_by_island" />
```

### Rows per page

`pageSize` sets how many rows show before the pager splits the result. The default is 10.

```mdx echo
<Table data="species_by_island" pageSize={5} />
```

### Choose and order columns

Each `<Column id>` picks one result column. Only the listed columns show, in the order listed.

```mdx echo
<Table data="species_by_island">
  <Column id="island" />
  <Column id="species" />
  <Column id="penguins" />
</Table>
```

### Column headers

`title` replaces a column's header text.

```mdx echo
<Table data="species_by_island">
  <Column id="species" />
  <Column id="sex" title="Sex" />
  <Column id="avg_body_mass_g" title="Average body mass (g)" />
</Table>
```

### Number formats

`fmt` formats a column with a format code. The bare codes `num`, `usd` and `pct` pick their decimals and unit from the whole column, so every cell reads in one unit. A code with a digit fixes the decimals: `pct1` shows one.

```mdx echo
<Table data="island_share">
  <Column id="island" />
  <Column id="penguins" fmt="num0" />
  <Column id="share" fmt="pct1" title="Share of penguins" />
</Table>
```

### Date formats

A `DATE` or `TIMESTAMP` column takes a date code: `longdate` spells the month out. With no `fmt`, a date shows as `2015-03-15`. Dates show as the query returns them, on the UTC clock, so every reader sees the same day.

```mdx echo
<Table data="wettest_days">
  <Column id="date" fmt="longdate" title="Day" />
  <Column id="weather" />
  <Column id="precipitation_mm" fmt="num1" title="Rain (mm)" />
</Table>
```

### Column layout

A reader hides, reorders and resizes columns without editing the page. The `Columns` button under the table opens a menu with a checkbox per column, a `Select all` box, and a `Reset` that brings back the authored columns, order and widths in one click. Drag a column row, or use its up and down buttons, to change the order. Hiding every column leaves a `No columns shown` row with `Show all columns` at the table itself.

Each header's right edge is a resize divider. Drag it, or focus it and press `ArrowLeft` and `ArrowRight`; `Home`, or a double click, returns that column to automatic width. The other columns hold their widths when one changes.

The layout belongs to this page and this query, in this browser: it survives a reload, and two queries on one page — or the same query name on another page — keep separate layouts. It never travels in the URL, so a shared link carries the page's filters and not its column layout.

`Download CSV` follows the table on screen: it holds the shown columns, in the shown order.

### Narrow with a filter

`filters` names the page filters whose selections narrow the table's query. A filter narrows on its `valueColumn`, so the query must return a column of that name. Pick an island below and the table re-queries; clear it and every row returns.

```mdx echo
<Dropdown id="island" data="island_share" valueColumn="island" title="Island" />

<Table data="species_by_island" filters="island" />
```

`filters` also takes a list, `filters={["island", "sex"]}`, and every listed filter narrows the query.

To narrow the table by a column's own values or range — a value checklist for text, a minimum/maximum for numbers, from/to for dates — add a [`<TableFilter>`](/filters/table-filter) beside it and list its id in `filters`.

### Pivot rows into columns

`pivot` names a result column whose distinct values become the table's columns, and `value` names the measure each cell aggregates. `agg` picks how: `sum` (the default) adds the measure, `count` counts its non-null values. The example below leaves one row per species and one column per island, summing the penguin counts.

With a pivot, `<Column>` children name the row keys instead of the shown columns. Here `species` is the only key, so the query's `sex` and `avg_body_mass_g` stay out of the table. Without children every column except `pivot` and `value` is a key; a key must be a result column and cannot be the pivot or the measure column.

Generated headers read the pivot value as text and their cells format `num0`. A row whose pivot value is null adds no cell, and a combination the query never returns reads `0`. More than 100 distinct values is an inline error rather than a silently narrower table — filter the query when a column takes more.

A pivot runs on the rows the page already loaded, so filters, the column layout and `Download CSV` behave as they do for any table.

```mdx echo
<Table data="species_by_island" pivot="island" value="penguins">
  <Column id="species" />
</Table>
```

### Download

The `Download CSV` button under a table saves all its rows, not only the page on screen, as a CSV file named after the query (`species_by_island.csv`). The rows come in the order the reader sorted them, under the headers the table shows. Cells hold the full raw values, not the grouped and rounded text on screen, and dates are ISO text. The file opens in Excel with accents intact.

A table narrowed by a filter downloads only the rows it shows, and a table with no rows shows its empty state and no button. A ` ```sql name display ` fence has the same button.

```mdx echo
<Table data="species_by_island" />
```

## Props

### Table

| Prop       | Type                 | Default      | What it does                                                          |
| ---------- | -------------------- | ------------ | --------------------------------------------------------------------- |
| `data`     | string               | required     | The name of a ` ```sql ` fence on the page                            |
| `pageSize` | number               | `10`         | Rows shown per page                                                   |
| `filters`  | string or string\[\] | none         | Page filter ids whose selections narrow the query                     |
| `pivot`    | string               | none         | The result column whose values become columns; needs `value`          |
| `value`    | string               | none         | The result column each pivot cell aggregates                          |
| `agg`      | `sum` or `count`     | `sum`        | How each pivot cell combines `value`                                  |
| children   | `<Column>` elements  | every column | The columns to show, in order; with a pivot, the row keys to group by |

### Column

| Prop    | Type   | Default                          | What it does                                                      |
| ------- | ------ | -------------------------------- | ----------------------------------------------------------------- |
| `id`    | string | required                         | The result column to show                                         |
| `title` | string | the column name in title case    | The header text                                                   |
| `fmt`   | string | numbers grouped with no decimals | A format code from [Format codes](/components/value#format-codes) |

## Errors

A mistake in a table's markup shows as a message where the table would be, and the rest of the page still renders. The message names the query and what is wrong: a `data` that names no fence on the page, a `<Column id>` the query does not return (with the columns it does return), or a `fmt` the column's values cannot take. A pivot also fails inline for a `pivot` or `value` the result lacks, a `sum` over a non-numeric measure, an aggregate other than `sum` or `count`, a `<Column>` key that is the pivot or measure column, or more than 100 distinct pivot values.
