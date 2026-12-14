---
title: Weekly review
icon: calendar
sql:
  orders: data/orders.parquet
---

# {$translations.weekly_review}

<Partial file="/partials/sample-data-note.md" />

<FilterBar>
  <Dropdown id="region" data="order_amounts" valueColumn="region" title="Region" filters={["region", "amount"]} />
  <Slider id="amount" data="order_amounts" valueColumn="amount" range title="Amount" filters={["region"]} />
  <DateRange id="ordered" valueColumn="order_date" title={$translations.ordered} />
  <Search id="q" column="region" title={$translations.search_regions} placeholder="e.g. West" data="order_detail" filters={["region", "amount", "ordered"]} />
  <TextInput id="order" title={$translations.order_id} placeholder="e.g. 42" />
  <Toggle id="large_orders" label={$translations.large_orders_only} />
</FilterBar>

<Row>
  <BigValue data="kpi" column="revenue" title="Quarter revenue" fmt="usd" delta="wow_pct" deltaFmt="pct1" text="last week vs. prior" sparkline="weekly_revenue" />
  <BigValue data="kpi" column="orders" title="Quarter orders" />
  <BigValue data="kpi" column="wow_pct" title="Revenue WoW" fmt="pct1" />
</Row>

<BarChart data="/queries/region_orders" x="region" y="revenue" title="Revenue by region" subtitle="Sum of order amounts, US dollars" labels filters={["region"]} select="crossfilter" />

<Note>Figures cover the 13-week trading quarter; the delta compares the
final week with the one before it.</Note>

<LineBreak lines={2} />

## {$translations.overview}

A standing read on the trading week: what moved, where it moved, and what
to watch next. Figures come from the `orders` data set shared with
the [orders overview](/).

<Callout type="info" title="Reading guide">
Every figure on this page re-runs live against the `orders` table — the
`?region=`, `?amount=`, `?ordered=`, `?q=`, `?order=` and `?large_orders=` URL
parameters scope the widgets that declare `filters` and the queries that
interpolate them. Charts cross-filter in session state, with no URL
parameter: a regional-split bar click or an order-mix legend toggle
narrows the `region`-filtered widgets, a drag across the order-size
histogram the `amount`-filtered ones; repeat the gesture (or click
the histogram once) to clear.
</Callout>

Quarter revenue closed at <Value data="kpi" column="revenue" fmt="usd" />,
up <Delta data="kpi" column="wow_pct" fmt="pct1" text="WoW" /> on the prior
week.

Order volume closed the quarter at 355 orders, up 18% on the final week
against the trailing four-week average. Revenue followed the same shape — growth concentrated
in the West region, where a single wholesale account contributed nearly a
third of the lift. No channel or region contracted; the question is
whether the West lift repeats or mean-reverts.

Average order value held flat at roughly $42, so the week's gain is
volume-led rather than price-led. Volume-led growth is the healthier
kind, but it also means the trend is sensitive to churn in a small number
of active accounts — the regional split below shows how concentrated the
week was.

```sql kpi
select
  sum(amount) as revenue,
  count(*) as orders,
  sum(case when week = (select max(week) from orders) then amount end)
    / nullif(sum(case when week = (select max(week) from orders) - 1 then amount end), 0)
    - 1 as wow_pct
from orders
where {{params.region}} is null or region = {{params.region}}
```

<Details title="Metric definitions">
- **Revenue** — `sum(amount)` over the quarter.
- **Order volume** — count of booked orders.
- **Revenue WoW** — the final week against the one before it, signed.
</Details>

<Details title="How the region filter works" open>
The `?region=` URL parameter feeds the widgets that declare
`filters=["region"]` — each re-queries its fence's result scoped to the
region. The KPI and sparklines read the same parameter through
`{{params.region}}`; the trend charts keep their full-quarter read.
</Details>

<Details title="Mobile summary" openMobile>
Revenue is up roughly 10% week over week on volume, led by the West.
</Details>

## {$translations.regional_split}

The West remains the largest region by revenue and was also the fastest
growing this week, widening its lead over the North. The South is flat
for a third consecutive week — not a decline, but no longer keeping pace
with the other two regions.

| Region | Orders | Revenue | WoW change |
| ------ | -----: | ------: | ---------: |
| West   |    140 |  $6,100 |       +16% |
| North  |    120 |  $4,800 |         0% |
| South  |     95 |  $3,700 |         0% |

```sql region_share echo display
-- builds on queries/region_orders.sql: each region's share of all orders
select region, orders,
  round(orders * 100.0 / sum(orders) over (), 1) as pct_of_total
from {{/queries/region_orders}}
order by orders desc
```

<Callout type="warning" title="Concentration risk">
The top five accounts drove 38% of weekly revenue, all of them in the
West and North. A quiet week for even one of them shows up directly in
the trend lines below.
</Callout>

## {$translations.order_mix}

Orders and revenue track together across the quarter — the weeks each
region booked more orders are the weeks it closed more revenue, and no
region's week reads as an outlier against that line. The mix is volume,
not a few oversized tickets carrying a region's number.

```sql region_week
select week, region, count(*) as orders, sum(amount) as revenue
from orders
group by week, region
order by week, region
```

<Tabs>
  <Tab title="Chart">
    <ScatterChart data="region_week" x="orders" y="revenue" series="region" xTitle="Orders" yTitle={$translations.revenue} title="Orders and revenue per region-week" subtitle="One point per region and week; revenue in US dollars" filters={["region"]} select="crossfilter" />
  </Tab>
  <Tab title="Table">
    <Table data="region_week" filters={["region"]} />
  </Tab>
</Tabs>

### {$translations.region_by_week}

Every region's week in one cell: a column per region, a row per week, and
the same order counts the scatter reads as points. The day-grain result
keeps `order_date` so the Ordered window can narrow it, and the `<Column>`
child names `week` as the only row key.

```sql region_week_orders
select week, region, order_date::varchar as order_date, count(*) as orders
from orders
group by all
order by week, region, order_date
```

<Table
  data="region_week_orders"
  pivot="region"
  value="orders"
  filters={["ordered"]}
>
  <Column id="week" />
</Table>

## {$translations.order_size}

Order amounts sit in a narrow band — the whole quarter's distribution
fits inside a few dollars around $41, so the week's lift is a volume
story rather than a ticket-size story. A wider spread would put the
average-order-value read above in question; this shape doesn't.

```sql order_amounts
-- varchar: the result table would render the raw DATE as epoch ms
select order_date::varchar as order_date, amount, region
from orders
```

<Histogram data="order_amounts" value="amount" title="Order amounts" subtitle="Orders per amount bin, US dollars" filters={["region", "amount", "ordered"]} select="crossfilter" />

The same distribution at order grain — the `<Table>` narrows on every
input above: the region pick, the amount range, the ordered window and
the region search through `filters`, a drag across the histogram through
the same `amount` clause, the order id and the large-orders switch
(`amount >= 44`) through the fence's own `{{params.*}}` clauses. The table's
own `Filter orders` control narrows it by column without a page reload, and
the download keeps exactly the rows it shows.

```sql order_detail
select order_id, order_date::varchar as order_date, region, amount
from orders
where ({{params.order}} is null or order_id::varchar = {{params.order}})
  and ({{params.large_orders}} is distinct from 'true' or amount >= 44)
```

<TableFilter
id="orders_filter"
data="order_detail"
columns={["region", "amount"]}
title="Filter orders"
/>

<Table
  data="order_detail"
  filters={["region", "amount", "ordered", "q", "orders_filter"]}
/>

## {$translations.row_check}

<Conditional>
  <If data="order_detail" filters={["q"]}>
    <Callout type="info" title={$translations.row_check_title}>
      Every order in the table above comes from a region your search matches.
      Type a region the data does not hold and this note says so instead.
    </Callout>
  </If>
  <Else>
    <Callout type="warning" title={$translations.row_check_empty}>
      No region matches your search, so the table above has no rows to show.
      Clear the region search box to bring them back.
    </Callout>
  </Else>
</Conditional>

## {$translations.trend_lines}

Weekly volume has climbed in four of the last five weeks. The shape is a
steady grind upward rather than a step change, which is consistent with
gradual account expansion rather than a promotion or seasonality effect.

```sql weekly_trend
select week, region, count(*) as orders,
  count(*) / sum(count(*)) over (partition by week) as share
from orders
group by week, region
order by week, region
```

<LineChart data="weekly_trend" x="week" y="orders" series="region" />

<AreaChart
  data="weekly_trend"
  x="week"
  y="orders"
  series="region"
  stacked="100%"
/>

<Heatmap data="weekly_trend" x="week" y="region" value="orders" />

Orders land on every day of the week in every region. Monday is the
busiest day everywhere and the other six sit close together, so the
lift is not one day's volume.

```sql region_weekday
select region, dayname(order_date) as weekday, count(*) as orders
from orders
group by region, weekday, isodow(order_date)
order by region, isodow(order_date)
```

<BarChart data="region_weekday" x="region" y="orders" series="weekday" title="Orders by region and weekday" subtitle="One bar per weekday, Monday first" />

```sql weekly_revenue
select week, sum(amount) as revenue
from orders
where {{params.region}} is null or region = {{params.region}}
group by week
order by week
```

Weekly revenue as a line <Sparkline data="weekly_revenue" /> and as
bars <Sparkline data="weekly_revenue" type="bar" />.

<LineChart data="weekly_revenue" x="week" y="revenue" title="Weekly revenue" subtitle="Sum of order amounts, US dollars" yFmt="usd0">
  <ReferenceLine y={1200} label="Weekly plan" />
</LineChart>

Returns and cancellations stayed inside their normal band — nothing in
the trend suggests the growth is being bought at the cost of order
quality.

### {$translations.quarter_detail}

Zooming out to the quarter, the West's lead is recent: the North carried
the first six weeks before the West overtook it. The South has been
flat-to-slightly-down all quarter, which makes this week's zero-change
reading part of a pattern rather than noise.

<Table data="weekly_trend">
  <Column id="region" title="Region" />
  <Column id="week" title="Week" />
  <Column id="orders" fmt="num0" title="Orders" />
  <Column id="share" fmt="pct1" title="Share of week" />
</Table>

## {$translations.by_region}

The same weekly revenue, once per region. The repeat reads the distinct
regions of `region_week` under the page's Region filter, and each section's
chart is narrowed to its own region's weeks by the filter the repeat holds —
one section per region, not one chart with a legend to read.

<Repeat
data="region_week"
column="region"
id="by_region"
filters="region"
title="{value}"

>

<LineChart
data="region_week"
x="week"
y="revenue"
filters={["by_region"]}
yFmt="usd0"
title="Weekly revenue"
subtitle="Sum of order amounts, US dollars"
/>
</Repeat>

## {$translations.takeaways}

- West growth is volume-led and concentrated — watch the top five
  accounts before calling it a trend.
- The South needs attention: three flat weeks is the longest stall this
  quarter.
- Marketplace allocation holds at ~32%; no action needed this week.
- Returns stayed inside the normal band, so the lift is clean.

<Row>
  <Stack>
    <Value data="kpi" column="revenue" fmt="usd" />
    <Note>quarter revenue, all regions</Note>
  </Stack>
  <Callout type="success" title="Clean lift">
    Returns and cancellations stayed inside their normal band — the
    week's growth is not being bought at the cost of order quality.
  </Callout>
</Row>

The watch list for next week's review is short and specific:

| Watch item             | Region | Trigger to act             |
| ---------------------- | ------ | -------------------------- |
| Top-five account churn | West   | Any quiet week ≥20% drop   |
| Flat-line streak       | South  | Fourth consecutive 0% week |
| Marketplace share      | All    | Sustained move above 35%   |

If none of these triggers fire, next week's review should read as a
continuation — same shape, updated numbers. If the South stalls again, it
graduates from watch item to its own section. Next week's review re-runs
the same sections against fresh data — the page edits itself once
`orders` updates.

The West's orders, read under its label in the page's language:

```sql west_orders echo display
-- the West's label in every language; the bound translation keeps this
-- language's, apostrophes included
with labels(region, label) as (values ('West', 'West'), ('West', 'l''Ouest'))
select label, count(*) as orders
from orders join labels using (region)
where label = {{$translations.region_west}}
group by label
```

<Accordion single>
  <AccordionItem title={$translations.methodology}>
    Figures aggregate the `orders` table over the 13-week quarter.
    Week over week compares the final week with the one before it; the
    regional split ranks regions by revenue.
  </AccordionItem>
  <AccordionItem title={$translations.data_quality}>
    Returns and cancellations stayed inside their normal band, and the
    `orders` extract carries no late-arriving adjustments this week.
  </AccordionItem>
</Accordion>

<Accordion>
  <AccordionItem title={$translations.change_log}>
    This week: markdown layout widgets across the page. Last week:
    scatter, histogram and heatmap views.
  </AccordionItem>
  <AccordionItem title={$translations.sources}>
    `data/orders.parquet` — the shared orders extract behind the
    [orders overview](/).
  </AccordionItem>
</Accordion>

Each region's share of orders as a chart, above the markup that draws it:

```mdx echo
<BarChart data="region_share" x="region" y="pct_of_total" />
```
