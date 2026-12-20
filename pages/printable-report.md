---
title: Printable report
icon: file
page_width: full
cards: true
sql:
  orders: data/orders.parquet
---

# Printable report

A quarter in one page, made to be printed. Pick a region, then use **Print** in
the header, or the browser's own print command, to save the report as a PDF.
The scope prints as a line of text instead of a filter input, every table row
prints rather than the page the pager shows, both tabs print under their own
titles, a chart and its note stay on one sheet, and the second half starts on a
new page.

<FilterBar>
  <Dropdown id="region" data="regions" valueColumn="region" title="Region" />
</FilterBar>

```sql regions
select distinct region from orders order by region
```

```sql totals
select sum(amount) as revenue, count(*) as orders, avg(amount) as avg_order
from orders
where {{params.region}} is null or region = {{params.region}}
```

<Row>
  <BigValue data="totals" column="revenue" title="Quarter revenue" fmt="usd" />
  <BigValue data="totals" column="orders" title="Quarter orders" />
  <BigValue data="totals" column="avg_order" title="Average order" fmt="usd" />
</Row>

```sql region_revenue
select region, sum(amount) as revenue
from orders
where {{params.region}} is null or region = {{params.region}}
group by region
order by region
```

<PrintGroup>
  <BarChart data="region_revenue" x="region" y="revenue" title="Revenue by region" subtitle="Sum of order amounts, US dollars" yFmt="usd0" />
  <Note>Sums cover the thirteen-week trading quarter the orders file holds.</Note>
</PrintGroup>

## The quarter, two ways

```sql weekly_revenue
select week, region, sum(amount) as revenue
from orders
where {{params.region}} is null or region = {{params.region}}
group by week, region
order by week, region
```

```sql weekly_orders
select week, region, count(*) as orders
from orders
where {{params.region}} is null or region = {{params.region}}
group by week, region
order by week, region
```

<Tabs>
  <Tab title="Revenue by week">
    <LineChart data="weekly_revenue" x="week" y="revenue" series="region" title="Revenue by week" subtitle="Sum of order amounts, US dollars" yFmt="usd0" />
  </Tab>
  <Tab title="Orders by week">
    <BarChart data="weekly_orders" x="week" y="orders" series="region" title="Orders by week" subtitle="Count of orders placed each week" />
  </Tab>
</Tabs>

## Every order

```sql recent_orders
select order_id, order_date::varchar as order_date, region, amount
from orders
where {{params.region}} is null or region = {{params.region}}
order by order_date desc, order_id desc
```

<Table data="recent_orders" />

<PageBreak />

## What the figures mean

<Details title="How the figures are built">
  Revenue sums the order amounts in `data/orders.parquet`, one row per order,
  with refunds already netted out. The weekly series groups those orders by
  their order week; the region filter narrows every figure on the page,
  including the table.
</Details>

<PrintGroup hide>
  <Note>This block is left off paper by `<PrintGroup hide>`: the figures above
  already cover it, and the raw feed is for the screen.</Note>

```sql raw_feed
select * from orders order by order_id desc limit 20
```

  <Table data="raw_feed" />

</PrintGroup>
