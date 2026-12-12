---
title: Candlestick chart
icon: chart-line
sidebar_position: 316
keywords: [candlestick, ohlc, open, high, low, close, volume, CandlestickChart]
---

# Candlestick chart

`<CandlestickChart>` draws one OHLC candle per period from a ` ```sql ` fence named by `data`. `x` names the period, `open`, `high`, `low` and `close` the four price legs, and an optional `volume` names a column drawn as a band under the price. A candlestick answers "how did this price move inside each period — where did it open and close, and how far did it range?"; for the closing price read as a line, use a [Line chart](/components/line-chart), and for the traded volume alone, a [Bar chart](/components/bar-chart).

The chart issues no query of its own and does not add up: it draws one candle per row the fence returns, in the query's order, so the fence's `order by` is the period order and two rows with the same `x` draw twice. A `DATE` or `TIMESTAMP` column ticks on a time axis; every other cell ticks on a category axis, so a numeric period is still one candle per distinct value. A date axis names its month on the first tick and again wherever the month changes, prints the bare day everywhere else, and spells the year out only where the data crosses one; `xFmt` overrides the label.

The body spans `open` to `close` and the wick spans `low` to `high`. By default a rising candle paints `--positive` and a falling one `--negative` — the same tokens a table's delta reads — and `upColor`/`downColor` repaint them. The price axis is scaled to the candles' range, so the bodies fill the grid instead of flattening against a zero baseline.

A row is dropped when its `x` is null (it has no period to sit on) or when any of the four legs is not a finite number: a candle with a missing leg would lie about the range. A null `high` does not draw a zero wick — the period is simply absent. A `volume` that is absent, null or non-finite draws no bar and never suppresses the candle.

`volume` draws a translucent bar series on a second value axis on the right, without gridlines, so the price keeps the left axis to itself. The volume axis tops out at three times the tallest bar, which keeps the band in the bottom third of the plot instead of competing with the candles. `volumeFmt` formats its ticks and its tooltip row.

Hovering a candle reads one tooltip for the period: the date, then Open, High, Low, Close and — when `volume` is bound — Volume. `xFmt` formats the date the tooltip and the axis pointer show, and `yFmt` the four price legs.

The examples on this page read this query. A widget names a query by the name after ` ```sql `, so `data="…"` below is always one of these names.

`share_price`:

```sql share_price echo
select day::date as day, open, high, low, close, shares
from prices
order by day
```

## Examples

### Candles from a query

`data`, `x` and the four legs are all a candlestick needs. One candle per row, no volume band, and the tooltip reads the period's prices.

```mdx echo
<CandlestickChart
  data="share_price"
  x="day"
  open="open"
  high="high"
  low="low"
  close="close"
/>
```

### A volume band

`volume="shares"` draws the day's traded shares as a bar under the price on its own right axis, so the days that moved can be read against the days that traded.

```mdx echo
<CandlestickChart
  data="share_price"
  x="day"
  open="open"
  high="high"
  low="low"
  close="close"
  volume="shares"
/>
```

### Up and down colours

`upColor` and `downColor` repaint the candle bodies. Without them a rise reads the theme's positive token and a fall its negative one, in both light and dark mode.

```mdx echo
<CandlestickChart
  data="share_price"
  x="day"
  open="open"
  high="high"
  low="low"
  close="close"
  upColor="#0a8f5a"
  downColor="#b42318"
/>
```

### Formats

`xFmt`, `yFmt` and `volumeFmt` each take a [format code](/components/value#format-codes): the date the tooltip and axis pointer show, the four price legs, and the volume band.

```mdx echo
<CandlestickChart
  data="share_price"
  x="day"
  open="open"
  high="high"
  low="low"
  close="close"
  volume="shares"
  xFmt="shortdate"
  yFmt="usd2"
  volumeFmt="num0k"
/>
```

## Props

| Prop        | Type                  | Default        | What it does                                                   |
| ----------- | --------------------- | -------------- | -------------------------------------------------------------- |
| `data`      | string                | required       | The name of a ` ```sql ` fence on the page                     |
| `x`         | string                | required       | The period column                                              |
| `open`      | string                | required       | The numeric column read as each candle's opening price         |
| `high`      | string                | required       | The numeric column read as each candle's high                  |
| `low`       | string                | required       | The numeric column read as each candle's low                   |
| `close`     | string                | required       | The numeric column read as each candle's closing price         |
| `volume`    | string                | none           | The numeric column drawn as a bar band on the right axis       |
| `xFmt`      | string                | the axis's own | A [format code](/components/value#format-codes) for the period |
| `yFmt`      | string                | auto-scaled    | A format code for the price legs and the tooltip               |
| `volumeFmt` | string                | whole numbers  | A format code for the volume band's ticks and tooltip row      |
| `upColor`   | string                | `--positive`   | A CSS colour for a rising candle body                          |
| `downColor` | string                | `--negative`   | A CSS colour for a falling candle body                         |
| `title`     | string                | none           | The chart's heading                                            |
| `subtitle`  | string                | none           | A line under the title                                         |
| `xTitle`    | string                | none           | The `x` axis name                                              |
| `yTitle`    | string                | none           | The price axis name                                            |
| `height`    | number                | `300`          | The chart's height in pixels                                   |
| `renderer`  | `"canvas"` or `"svg"` | `"canvas"`     | How the chart is drawn                                         |
| `filters`   | string or string\[\]  | none           | Page filter ids whose selections narrow the query              |

## Errors

A mistake in a candlestick's markup shows as a message where the chart would be, and the rest of the page still renders. The message names the query and what is wrong: a `data` that names no fence on the page, an `x`, `open`, `high`, `low`, `close` or `volume` the query does not return (with the columns it does return), or a format code the column cannot take. A query that returns no rows shows "0 rows" in the chart's place, at the chart's height.
