---
description: A region's revenue, week by week, from the query the component declares
attributes:
  region:
    type: string
    required: true
    options: [North, South, West]
---

```sql weekly
select week, sum(amount) as revenue
from orders
where region = '{{$region}}'
group by week
order by week
```

**{{$region}}** revenue, week by week <Sparkline data="weekly" x="week" y="revenue" label="{{$region}} revenue, week by week" />
