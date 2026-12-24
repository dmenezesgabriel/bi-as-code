---
title: Expression refs
icon: table
sql:
  orders: data/orders.parquet
---

# Expression refs

A widget names its query either as a string or as an MDX expression. The
expression form is read by the compile, so it reads any `queries/` file the
same way and fails at the attribute when the name is wrong — the page never
evaluates it.

## A fence, named by an expression

```sql region_totals
select region, count(*) as orders
from orders
group by region
order by orders desc
```

<Table data={region_totals} />

## A queries/ file, named by an expression

<Table data={region_orders} />

## The same file, named as a string

<Table data={"/queries/region_orders"} />
