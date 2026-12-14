---
title: Repeat
icon: layers
sidebar_position: 410
keywords: [repeat, loop, iterate, per value, facets, sections, Repeat]
---

# Repeat

`<Repeat>` draws one labelled section of the page per value, and holds a filter at that value for everything inside it: a chart, a table and a note per region, each reading only its own region's rows. The values come from one of two sources. `data` with `column` gives one section per distinct non-null value of that column in the query's rows; `filter` gives one section per value the reader picked, with no query at all. `id` names the filter each section holds — a child lists that id in its own `filters` to be narrowed to the section's value, and every other filter on the page still reaches it. The label is plain text rather than a heading, so the table of contents keeps one entry per authored heading. A source with no values draws no section and no message: the page's own empty state explains it.

The widget examples on this page read this query. A widget names a query by the name after ` ```sql `, so `data="…"` below is always this name.

`island_species`:

```sql island_species echo
select island, species, count(*) as penguins
from penguins
group by island, species
order by island, species
```

Every filter on a page shares its URL, so each example below gives its filter its own `id`.

## Examples

### One section per value

`column` names the column whose distinct values become sections, `id` the filter each section holds, and `title` the label — `{value}` is replaced with the section's value, and without `title` the value alone is the label. A child that lists the `id` in `filters` keeps only that section's rows, so each table below holds its own island's species. `filters` narrows the rows the values are read from, so a page filter narrows the sections too: pick an island above and the three sections become that island's one.

```mdx echo
<MultiSelect
  id="island_pick"
  data="island_species"
  valueColumn="island"
  title="Narrow to an island"
/>

<Repeat
  data="island_species"
  column="island"
  id="by_island"
  filters="island_pick"
  title="Island: {value}"
>
  <Table data="island_species" filters={["by_island"]} />
</Repeat>
```

When the values hold nothing — a search matches no row, or the query returns no rows — the repeat draws no section at all.

### One section per picked value

`filter` in place of `data` reads the values the page filter holds, so the sections follow a pick made anywhere on the page, and a pick held in the URL draws them on the first paint. `column` names the column each section's filter narrows. A cleared field holds nothing, so the `<If filter="…" condition="no_value">` notice in front of the repeat says what to do: pick an island and its section appears, pick two and there are two, ordered by value.

```mdx echo
<MultiSelect
  id="island_picked"
  data="island_species"
  valueColumn="island"
  title="Pick islands"
/>

<Conditional>
  <If filter="island_picked" condition="no_value">
    <Callout type="info" title="Pick an island">
      One section per picked island appears below.
    </Callout>
  </If>
</Conditional>

<Repeat
  filter="island_picked"
  column="island"
  id="by_picked"
  title="Island: {value}"
>
  <Table data="island_species" filters={["by_picked"]} />
</Repeat>
```

## Props

| Prop      | Type                      | Default   | What it does                                                              |
| --------- | ------------------------- | --------- | ------------------------------------------------------------------------- |
| `data`    | string                    | —         | The query whose rows yield the values; one of `data` or `filter`          |
| `column`  | string                    | required  | The column whose distinct values become sections                          |
| `id`      | string                    | required  | The filter each section holds, and a child lists to be narrowed           |
| `filters` | string or list of strings | —         | Filters that narrow the rows the values are read from (`data` only)       |
| `filter`  | string                    | —         | The filter whose picked values become sections; one of `data` or `filter` |
| `title`   | string                    | `{value}` | The section label, with `{value}` replaced by the section's value         |

## Errors

A misuse draws a red message where the sections would be, and the rest of the page still renders:

- Missing `data`/`filter`, both at once, a missing `column`, a missing `id`, or no children: the message names the prop or the clause it broke.
- A values query that fails, or a `data` naming no query on the page, draws one message in place of the sections, naming the column and the query's error.
