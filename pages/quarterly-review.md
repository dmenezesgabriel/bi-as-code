---
title: Quarterly review
icon: chart-line
page_width: full
cards: true
sql:
  prices: data/share-prices.csv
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
