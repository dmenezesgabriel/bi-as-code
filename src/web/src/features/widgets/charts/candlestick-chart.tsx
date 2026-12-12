import type { ReactElement } from "react";
import { BoundChart } from "./bound-chart";
import { chartFrameProps } from "./frame-props";
import { toCandlestick } from "./to-candlestick";
import { toCandlestickOption } from "./to-candlestick-option";
import type { CandlestickChartProps, CandlestickSpec } from "./types";
import { useChartTokens } from "./use-chart-tokens";

/**
 * The `<CandlestickChart>` MDX widget: an OHLC series bound to a named
 * ```sql fence on the same page. `x`/`open`/`high`/`low`/`close` name result
 * columns and the fence owns the aggregation and the order; an optional
 * `volume` column draws a translucent bar band on a second value axis. A row
 * whose x is null or whose legs are not all finite does not draw — a candle
 * missing a leg would lie about the range. Up candles paint `--positive` and
 * down candles `--negative` unless `upColor`/`downColor` override them. Like
 * every chart it is a registry read — no query of its own; a filtered-empty
 * fence renders the empty face, and a bad column or fmt names it on the
 * error face. `filters` is its only cross-filter surface: a candle's datum
 * is five numbers, not the `[x, y]` tuple a point click predicates.
 *
 * @example
 * <CandlestickChart data="share_price" x="day" open="open" high="high" low="low" close="close" volume="shares" />
 */
export function CandlestickChart({
  renderer,
  ...props
}: CandlestickChartProps): ReactElement {
  const tokens = useChartTokens();
  return (
    <BoundChart
      {...chartFrameProps(props)}
      renderer={renderer}
      model={(rows) => toCandlestick(rows, candleSpec(props))}
      isEmpty={(model) => model.candles.length === 0}
      option={(model) => toCandlestickOption(model, props, tokens)}
    />
  );
}

/** The column bindings `toCandlestick` reads, kept apart from the card chrome. */
function candleSpec(props: CandlestickChartProps): CandlestickSpec {
  return {
    x: props.x,
    open: props.open,
    high: props.high,
    low: props.low,
    close: props.close,
    volume: props.volume,
  };
}
