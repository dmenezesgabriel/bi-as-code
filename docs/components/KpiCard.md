---
description: One figure with its caption, over the query the calling page names
attributes:
  title:
    type: string
    required: true
  data:
    type: query
    required: true
  column:
    type: string
    default: revenue
  format:
    type: string
    default: usd0
    options: [usd0, usd0m, num0, pct1]
---

<BigValue data="{{$data}}" column="{{$column}}" fmt="{{$format}}" title="{{$title}}" />
