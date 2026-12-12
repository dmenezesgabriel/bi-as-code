import type { Row } from "../../data/types";
import type { SqlBlock } from "../../pages/types";

/**
 * The fence a candlestick binds: one trading day per row, the four OHLC legs
 * and the day's share count. The page casts `day` to `DATE`, so the cells
 * reach the chart as `Date` objects and tick on the time axis.
 */
export const SHARE_PRICE: SqlBlock = {
  name: "share_price",
  sql: "select day::date as day, open, high, low, close, shares, desk from prices order by day",
};

/** Six trading days of one share, in the query's own order. */
export const PRICE_ROWS: Row[] = [
  {
    day: new Date(Date.UTC(2026, 0, 5)),
    open: 96.2,
    high: 99.4,
    low: 95.1,
    close: 98.8,
    shares: 4_820_000,
    desk: "Equities",
  },
  {
    day: new Date(Date.UTC(2026, 0, 6)),
    open: 98.8,
    high: 100.6,
    low: 97.4,
    close: 97.9,
    shares: 5_140_000,
    desk: "Equities",
  },
  {
    day: new Date(Date.UTC(2026, 0, 7)),
    open: 97.9,
    high: 98.2,
    low: 94.3,
    close: 94.8,
    shares: 3_760_000,
    desk: "Equities",
  },
  {
    day: new Date(Date.UTC(2026, 0, 8)),
    open: 94.8,
    high: 96.1,
    low: 92.7,
    close: 95.4,
    shares: 4_090_000,
    desk: "Equities",
  },
  {
    day: new Date(Date.UTC(2026, 0, 9)),
    open: 95.4,
    high: 99.8,
    low: 95.0,
    close: 99.1,
    shares: 5_720_000,
    desk: "Equities",
  },
  {
    day: new Date(Date.UTC(2026, 0, 12)),
    open: 99.1,
    high: 101.4,
    low: 98.6,
    close: 101.0,
    shares: 4_460_000,
    desk: "Equities",
  },
];

/** The option fields a candlestick's stories and unit tests read back. */
export interface CandlestickOptionProbe {
  readonly xAxis?: readonly { readonly type?: string }[];
  readonly yAxis?: readonly {
    readonly position?: string;
    readonly max?: number;
    readonly scale?: boolean;
  }[];
  readonly series?: readonly {
    readonly type?: string;
    readonly yAxisIndex?: number;
    readonly data?: readonly unknown[];
    readonly itemStyle?: {
      readonly color?: string;
      readonly color0?: string;
    };
  }[];
  readonly aria?: {
    readonly label?: { readonly description?: string };
  };
}
