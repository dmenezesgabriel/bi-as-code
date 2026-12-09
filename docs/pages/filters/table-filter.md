---
title: Table filter
icon: filter
sidebar_position: 510
keywords: [filter, table, column, narrow, values, range]
---

# Table filter

`<TableFilter>` narrows a table to the rows whose columns match what a reader picks, without leaving the page. It is a page filter, so its conditions live in the URL and every widget that declares its `id` in `filters` re-queries under them.

Two parts wire it up: the filter names the query whose rows supply its columns, and the table names the filter id.

```mdx
<TableFilter
  id="filter_species"
  data="species_by_island"
  title="Filter species"
/>

<Table data="species_by_island" filters="filter_species" />
```

`species_by_island`:

```sql species_by_island echo
select species, island, sex, count(*) as penguins, avg(body_mass_g) as avg_body_mass_g
from penguins
where sex is not null
group by all
order by all
```

## Examples

### Filter by a column

The trigger lists every column of the query that can be narrowed — text, number and date columns. Pick one, choose its values or range, and choose `Apply`.

```mdx echo
<TableFilter
  id="filter_species"
  data="species_by_island"
  title="Filter species"
/>

<Table data="species_by_island" filters="filter_species" />
```

### Text values

A text column opens a searchable checklist of its distinct values, each with the number of rows it holds. Picking one or more values narrows the table to those rows.

```mdx echo
<TableFilter
  id="filter_island"
  data="species_by_island"
  columns={["island"]}
  title="Filter islands"
/>

<Table data="species_by_island" filters="filter_island" />
```

### Number and date ranges

A number column takes a minimum and a maximum; a date column takes a from and a to. Either end may be left empty, and a reversed pair cannot be applied.

`weather_readings`:

```sql weather_readings echo
select date, weather, precipitation as precipitation_mm
from weather
```

```mdx echo
<TableFilter
  id="filter_weather"
  data="weather_readings"
  columns={["date", "precipitation_mm"]}
  title="Filter readings"
/>

<Table data="weather_readings" filters="filter_weather" />
```

### Several conditions

One condition per column, all combined with AND. Each applied condition gets a chip above the table; remove one chip, or choose `Clear all` to drop them together.

```mdx echo
<TableFilter
  id="filter_species_two"
  data="species_by_island"
  columns={["species", "island"]}
  title="Filter species"
/>

<Table data="species_by_island" filters="filter_species_two" />
```

### The URL and a reload

The whole state is one URL parameter, `?filter_species={"conditions":[…]}`, so a reload or a shared link restores the chips and the narrowed rows. A condition the query can no longer serve — a renamed column, a changed type — is dropped once the rows load instead of breaking the page.

### The download

A table narrowed by a column filter downloads exactly the rows it shows, across every page, under the headers on screen. A result narrowed to nothing shows its empty state and no `Download CSV` button.

### One condition at a time

A column has one condition. Choosing another value for the same column replaces the old condition rather than adding an AND that could never match.

## Props

### TableFilter

| Prop      | Type     | Default                 | What it does                                                        |
| --------- | -------- | ----------------------- | ------------------------------------------------------------------- |
| `id`      | string   | required                | The page filter id a table declares in `filters`                    |
| `data`    | string   | required                | The name of a ` ```sql ` fence whose rows supply columns and values |
| `columns` | string[] | every filterable column | Which columns the trigger offers                                    |
| `title`   | string   | `Filter`                | The trigger's text                                                  |

## Errors

A mistake shows where the trigger would sit, and the rest of the page still renders. The message names the query and what is wrong: a `data` that names no fence on the page, an unfilterable `columns` entry (with the columns that can be filtered), or the query's own error. While the query is loading the trigger stays disabled rather than offering columns that are not there yet.
