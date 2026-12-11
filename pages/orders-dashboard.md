---
title: Orders dashboard
icon: layout-dashboard
page_width: full
cards: true
sql:
  orders: data/orders.parquet
  checkout: data/checkout-stages.csv
---

# Orders dashboard

The quarter's orders at a glance. This page sets `page_width: full` and
`cards: true` in its front-matter, so it spans the space beside the sidebar
and each big value, chart and table sits on its own card; every other page
keeps the article column. Pick a region to narrow the order figures, or
toggle a channel in the order-mix legend to narrow the channel figures.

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

<BarChart data="region_revenue" x="region" y="revenue" title="Revenue by region" subtitle="Sum of order amounts, US dollars" export="revenue-by-region" />

```sql weekly_orders
select week, region, count(*) as orders
from orders
where {{params.region}} is null or region = {{params.region}}
group by week, region
order by week, region
```

<LineChart data="weekly_orders" x="week" y="orders" series="region" title="Orders by week" subtitle="Count of orders placed each week, per region" />

The mix by sales channel, and how far its traffic gets through checkout.
Toggling a channel in the donut's legend hides that slice and narrows every
widget below that reads `channel`; toggling it back restores the whole mix.
The choice lasts for the page visit — a reload starts with every channel on,
and the URL stays bare. The funnel's stages keep their own order from visit
to purchase, its names sit in its legend and each stage carries its session
count inside, where the stage is wide enough. Below it, the same sessions
read as a treemap — one band per channel, its stages sized inside — and as a
flow from each channel into the stages it reaches; both follow the donut's
toggle. The radar and the polar ring close the section over those same
stages — one shape and one stack per channel — so a channel's drop-off reads
at a glance.

```sql channel_mix
select channel, share, orders
from channels
order by orders desc
```

<PieChart data="channel_mix" category="channel" value="orders" innerRadius={55} title="Order mix by channel" subtitle="Orders per channel, and each channel's share of the quarter" select="crossfilter" filters={["channel"]} />

```sql checkout_funnel
select stage, sum(sessions) as sessions
from checkout
group by stage
order by min(stage_order)
```

<FunnelChart data="checkout_funnel" category="stage" value="sessions" legend title="Checkout funnel" subtitle="Sessions reaching each stage, all channels" />

```sql session_flow
select channel, stage, sessions
from checkout
order by channel, stage_order
```

<Treemap data="session_flow" category="stage" value="sessions" group="channel" filters={["channel"]} title="Sessions by channel and stage" subtitle="Sessions at each stage, banded by the channel they came from" />

<SankeyChart data="session_flow" source="channel" target="stage" value="sessions" filters={["channel"]} title="Channel to stage flow" subtitle="Sessions flowing from a channel into each stage" />

<RadarChart data="session_flow" category="stage" value="sessions" series="channel" select="crossfilter" filters={["channel"]} title="Checkout shape by channel" subtitle="Sessions at each stage, one shape per channel" />

<PolarChart data="session_flow" category="stage" value="sessions" series="channel" select="crossfilter" filters={["channel"]} title="Checkout ring by channel" subtitle="Sessions at each stage, one ring segment per channel" />

```sql sessions_by_channel
select channel, sum(sessions) as sessions
from checkout
group by channel
order by sessions desc
```

<BarChart data="sessions_by_channel" x="channel" y="sessions" filters={["channel"]} title="Sessions by channel" subtitle="Traffic entering the funnel" />

```sql recent_orders
select order_id, order_date::varchar as order_date, region, amount
from orders
where {{params.region}} is null or region = {{params.region}}
order by order_date desc, order_id desc
```

<Table data="recent_orders" />
