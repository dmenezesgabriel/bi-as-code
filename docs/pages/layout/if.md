---
title: If
icon: list-checks
sidebar_position: 409
keywords:
  [
    conditional,
    branch,
    else,
    else if,
    has rows,
    no rows,
    empty state,
    If,
    Conditional,
  ]
---

# If

`<Conditional>` groups up to four branches and draws the first one whose question answers yes, in the order they are written: an `<If>`, any `<ElseIf>` after it, and an optional `<Else>` last. A branch asks one of two questions: whether a query still has rows under the filters that narrow it, or whether a filter holds a value the reader picked. Give the branch `data` (with `filters`) for the first question and `filter` for the second. Every branch asks as soon as the page mounts, so a new pick or a typed search re-decides the chain without a reload, and the branch on screen stays until a new answer lands. A chain where nothing matches and no `<Else>` was written draws nothing.

The widget examples on this page read these queries. A widget names a query by the name after ` ```sql `, so `data="…"` below is always one of these names.

`island_species`:

```sql island_species echo
select island, species, count(*) as penguins
from penguins
group by island, species
order by island, species
```

`species_count`:

```sql species_count echo
select species, count(*) as penguins
from penguins
group by species
order by penguins desc
```

Every filter on a page shares its URL, so each example below gives its filter its own `id`.

## Examples

### Show a notice when the query has rows

`data` names the query to count, `filters` lists the filters that narrow it, and `condition="has_rows"` — the default — draws the children while the count is above zero. `<Else>` draws instead when no branch before it matched. Type `zzz` in the search box: no species matches, the count reaches zero and the `<Else>` notice takes the callout's place; clear the box and the callout comes back.

```mdx echo
<Search id="species_search" column="species" title="Species" />

<Conditional>
  <If data="island_species" filters="species_search">
    <Callout type="info" title="Rows match">
      Some penguin rows come from a species your search matches.
    </Callout>
  </If>
  <Else>
    <Callout type="warning" title="No rows">
      No species matches your search. Clear the box to bring the rows back.
    </Callout>
  </Else>
</Conditional>
```

### Ask when the query has no rows

`condition="no_rows"` asks the opposite question of the same count: the children draw only when the query has no rows left. The callout below appears once a search matches nothing.

```mdx echo
<Search id="island_search" column="island" title="Island" />

<Conditional>
  <If data="island_species" filters="island_search" condition="no_rows">
    <Callout type="warning" title="Nothing left">
      No island matches your search.
    </Callout>
  </If>
</Conditional>
```

### Ask about a filter's value

A `filter` in place of `data` reads the value that filter holds, with no query at all: `condition="has_value"` — the default — draws while the reader has picked something, `no_value` while the filter is empty. A pick held in the URL decides on the first paint. Pick a species above to swap the notice for the confirmation.

```mdx echo
<MultiSelect
  id="species_pick"
  data="species_count"
  valueColumn="species"
  title="Species"
/>

<Conditional>
  <If filter="species_pick" condition="no_value">
    <Callout type="info" title="Pick a species">
      Nothing is filtered until you pick one.
    </Callout>
  </If>
  <Else>
    <Callout type="success" title="Showing your picks">
      The page now follows the species you picked.
    </Callout>
  </Else>
</Conditional>
```

### Ask a second question with `<ElseIf>`

`<ElseIf>` takes the same props as `<If>` and is asked only when every branch before it answered no, so the chain reads top to bottom. Here the species search is asked first and the island search second: type `zzz` in the species box and the first question answers no, so the island question decides — an empty box narrows nothing, so it answers yes. Type `zzz` in both boxes and the `<Else>` notice draws.

```mdx echo
<Search id="species_chain" column="species" title="Species" />
<Search id="island_chain" column="island" title="Island" />

<Conditional>
  <If data="island_species" filters="species_chain">
    <Callout type="info" title="The species search matched">
      Some rows carry a species your search matches.
    </Callout>
  </If>
  <ElseIf data="island_species" filters="island_chain">
    <Callout type="info" title="The island search matched">
      Some rows carry an island your search matches.
    </Callout>
  </ElseIf>
  <Else>
    <Callout type="warning" title="Neither search matched">
      No row carries a species or an island either search matches.
    </Callout>
  </Else>
</Conditional>
```

A chain whose every question answers no and that has no `<Else>` draws nothing at all — no box and no message. Put the explanation for the empty state in an `<Else>`.

## Props

`<Conditional>` and `<Else>` take no props. `<If>` and `<ElseIf>` take:

| Prop        | Type                                           | Default                                       | What it does                                                |
| ----------- | ---------------------------------------------- | --------------------------------------------- | ----------------------------------------------------------- |
| `data`      | string                                         | —                                             | The query whose rows are counted; one of `data` or `filter` |
| `filters`   | string or list of strings                      | —                                             | Filters that narrow the counted rows                        |
| `filter`    | string                                         | —                                             | The filter whose value is read; one of `data` or `filter`   |
| `condition` | `has_rows`, `no_rows`, `has_value`, `no_value` | `has_rows` on `data`, `has_value` on `filter` | The answer that draws the children                          |

## Errors

A misuse draws a red message where the block would be, and the rest of the page still renders:

- Both `data` and `filter`, or neither, names the clause the branch broke.
- `condition` is checked against the source: only `has_rows` and `no_rows` answer a `data` branch, and only `has_value` and `no_value` a `filter` branch.
- A branch outside `<Conditional>` reports that it must be a direct child of one.
- A `<Conditional>` with no branch, with a first child that is not `<If>`, with an `<Else>` that is not the only one and last, or with a child that is not a branch, names the rule it broke.
- A count whose query fails, or that names a query the page does not hold, draws one message naming the branch and the query's error, and no branch draws. Nothing shows while the first count is in flight.
