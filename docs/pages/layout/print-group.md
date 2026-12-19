---
title: Print group
icon: layers
sidebar_position: 412
keywords: [print, pdf, group, keep together, hide, PrintGroup]
---

# Print group

`<PrintGroup>` keeps its children together on one sheet, and `hide` leaves the whole group out of a printed copy while the page keeps it on screen. A card, chart and table row already stay together on their own; the group is for content that belongs together without each piece being a block — a chart and the note under it, a figure and its source line.

`hide` is how a page leaves an interactive panel out of a PDF: a chart that only works with a pointer, a table the summary beside it already covers. The page still shows it; the printed copy does not.

The examples below read this query.

`species_mass`:

```sql species_mass
select species, round(avg(body_mass_g)) as body_mass_g
from penguins
group by species
order by species
```

## Keep a block together

```mdx echo
<PrintGroup>
  <BarChart data="species_mass" x="species" y="body_mass_g" />
  <Note>Grams, Palmer Archipelago penguins.</Note>
</PrintGroup>
```

## Leave a block off paper

```mdx echo
<PrintGroup hide>
  <FilterBar>
    <Dropdown
      id="print_species"
      data="species_mass"
      valueColumn="species"
      title="Species"
      filters={["species"]}
    />
  </FilterBar>
</PrintGroup>
```

## Props

| Prop   | Type    | Default | What it does                                  |
| ------ | ------- | ------- | --------------------------------------------- |
| `hide` | boolean | `false` | Leave the group out of a printed or PDF copy. |
