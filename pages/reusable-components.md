---
title: Reusable components
icon: package
sql:
  orders: data/orders.parquet
---

# Reusable components

Two page tags this project owns, each one markdown file under `components/`.
A page calls them exactly as it calls a built-in widget, and the compile
checks every attribute the page passes against what the file declares — so a
misspelled attribute fails the page here, at the line that wrote it.

## A card the page feeds

`components/KpiCard.md` draws one figure and takes the query from its call
site. Both cards below read this page's `monthly_revenue` fence; the page
picks the column and the format, the component keeps the shape.

```sql monthly_revenue
select sum(amount) as revenue, count(*) as orders
from orders
```

<Row>
  <KpiCard title="Revenue, this quarter" data="monthly_revenue" />
  <KpiCard title="Orders, this quarter" data="monthly_revenue" column="orders" format="num0" />
</Row>

## A card that brings its own query

`components/RevenueSpark.md` declares the fence it draws, so a page that
calls it writes no SQL at all — only the region it wants. Two calls mean two
copies of that fence, each named for its own call site, so the West and the
North read their own rows and never each other's.

<Row>
  <RevenueSpark region="West" />
  <RevenueSpark region="North" />
</Row>

## What the compile checks

Every attribute above is checked before the page runs: the name (an
undeclared one suggests the closest declared name), `required`, the declared
`type` — `string`, `number`, `boolean` or `query` — and the `options` list a
string attribute restricts itself to. A `data=` attribute must name a fence
this page declares or a `/queries/` file the project ships, wherever the
fence came from.

Editing either file updates every page that calls it, in place, while
`biac dev` runs. The docs project's own Pages section carries the full set of
rules and their messages — it registers `docs/components/KpiCard.md` the same
way this project registers the card above.
