import type { Row } from "../../data/types";
import type { SqlBlock } from "../../pages/types";
import type { ComboMeasure } from "./types";

/** The page's combo: revenue bars on the left axis against the margin line on the right. */
export const COMBO_MEASURES: readonly ComboMeasure[] = [
  { y: "revenue", mark: "bar", fmt: "usd0" },
  { y: "margin", mark: "line", axis: "y2", fmt: "pct0" },
];

/**
 * The fence a combo binds: one quarter per row, the revenue the bars read
 * and the margin the line reads on the right axis. `quarter` is a category,
 * so both marks share one band axis.
 */
export const QUARTER_MARGIN: SqlBlock = {
  name: "quarterly_margin",
  sql: "select quarter, revenue, margin from quarters order by quarter",
};

/** Four quarters of revenue and margin, in the query's own order. */
export const QUARTER_ROWS: Row[] = [
  { quarter: "Q1", revenue: 1_200_000, margin: 0.32, orders: 4_100 },
  { quarter: "Q2", revenue: 1_464_000, margin: 0.35, orders: 4_700 },
  { quarter: "Q3", revenue: 1_310_000, margin: 0.29, orders: 4_400 },
  { quarter: "Q4", revenue: 1_620_000, margin: 0.38, orders: 5_100 },
];

/**
 * The consumer fence a combo's point click and brush narrow — one row per
 * quarter, keyed by the same column the chart publishes.
 */
export const QUARTER_OPTS: SqlBlock = {
  name: "opts",
  sql: "select * from opts",
};

export const QUARTER_OPTS_ROWS: Row[] = [
  { quarter: "Q1", amount: 12 },
  { quarter: "Q2", amount: 30 },
  { quarter: "Q3", amount: 48 },
  { quarter: "Q4", amount: 64 },
];

/** The option fields a combo's stories and unit tests read back. */
export interface ComboOptionProbe {
  readonly grid?: readonly { readonly right?: number }[];
  readonly xAxis?: readonly {
    readonly type?: string;
    readonly name?: string;
  }[];
  readonly yAxis?: readonly {
    readonly name?: string;
    readonly position?: string;
    readonly splitLine?: { readonly show?: boolean };
    readonly axisLabel?: {
      readonly formatter?: (value: unknown) => string;
    };
  }[];
  readonly series?: readonly {
    readonly name?: string;
    readonly type?: string;
    readonly yAxisIndex?: number;
    readonly areaStyle?: unknown;
    readonly symbolSize?: number;
    readonly data?: readonly (readonly unknown[])[];
  }[];
  readonly legend?: readonly {
    readonly selected?: Readonly<Record<string, boolean>>;
  }[];
  readonly tooltip?: readonly { readonly formatter?: unknown }[];
  readonly aria?: {
    readonly label?: { readonly description?: string };
  };
}
