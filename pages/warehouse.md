---
title: Warehouse
icon: warehouse
---

# Warehouse

This page reads a DuckDB database file over HTTP. `biac.config.ts` declares it as `sources.warehouse`, so the browser attaches it read-only under that name and a query reads `warehouse.orders` as if the table sat in a `sql:` file. The example ships one in `data/warehouse.duckdb`; copy `.env.example` to `.env` and set `BIAC_WAREHOUSE_URL` to read a database on another host instead.

```sql warehouse_orders
select order_id, ordered_at, region, channel, amount
from warehouse.orders
order by amount desc
```

<Table data="warehouse_orders" title="Warehouse orders" subtitle="Every order in the attached database, largest first" />

```sql warehouse_revenue
select region, sum(amount) as revenue
from warehouse.orders
group by region
order by revenue desc
```

<BarChart data="warehouse_revenue" x="region" y="revenue" title="Revenue by region" subtitle="Sum of order amounts, US dollars" />
