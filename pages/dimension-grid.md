---
title: Dimension grid
icon: table
sql:
  segments: data/order-segments.csv
---

# Dimension grid

Revenue by region and by customer segment. The grid below groups the query by each of its text columns: every column lists its dimension's top values with the revenue they hold, and the bar behind a value is its share of that column's top value. Picking values in one column narrows the other column and every widget that names the grid's `id` in `filters`; the table below names it, so it keeps the rows the picks leave. A pick is one URL parameter, so a reload or a shared link opens the page with it pressed.

```sql order_segments
select region, segment, orders, revenue
from segments
```

<DimensionGrid id="segments" data="order_segments" metric="sum(revenue)" fmt="usd0" title="Revenue by segment" subtitle="Regions and customer segments, US dollars" />

<Table data="order_segments" filters="segments" title="Order segments" subtitle="Every segment's orders and revenue" />
