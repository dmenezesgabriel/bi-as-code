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
    default: usd
    options: [usd, usd0k, num0, pct0]
---

<BigValue data="{{$data}}" column="{{$column}}" fmt="{{$format}}" title="{{$title}}" />
