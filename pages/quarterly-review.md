---
title: Quarterly review
icon: chart-line
page_width: full
cards: true
sql:
  prices: data/share-prices.csv
  bridge: data/revenue-bridge.csv
  quarters: data/quarterly-margin.csv
---

# Quarterly review

The quarter's share price, one candle per trading day: the body spans open to
close, the wick the day's low to high, and the volume band sits under the
price so the days that moved can be read against the days that traded.

```sql share_price
select day::date as day, open, high, low, close, shares
from prices
order by day
```

<CandlestickChart data="share_price" x="day" open="open" high="high" low="low" close="close" volume="shares" title="Share price" subtitle="Daily open, high, low and close, with the day's traded shares" />

How the quarter's revenue moved. Q1 stands as the opening total, each bar
after it adds or subtracts from the running total, and the chart closes the
bridge with Q2's own figure — a bar the query never returned. The key under
the plot names the three kinds: a rise, a fall and a total.

```sql revenue_bridge
select stage, amount, kind
from bridge
order by bridge_order
```

<WaterfallChart data="revenue_bridge" x="stage" y="amount" barType="kind" totalLabel="Q2 revenue" yFmt="num0k" title="Revenue bridge" subtitle="From Q1 revenue to Q2 revenue, in thousands of dollars" />

Revenue and the margin it earned, quarter by quarter. The bars read the left
axis in dollars; the margin line reads its own axis on the right in percent,
so the two units never share a tick.

```sql quarterly_margin
select quarter, revenue, margin
from quarters
order by quarter
```

<ComboChart data="quarterly_margin" x="quarter" measures={[{ y: "revenue", mark: "bar", fmt: "usd0k" }, { y: "margin", mark: "line", axis: "y2", fmt: "pct0" }]} title="Revenue and margin" subtitle="Quarterly revenue in thousands of dollars against the margin line on the right axis" yTitle="Revenue" y2Title="Margin" />
