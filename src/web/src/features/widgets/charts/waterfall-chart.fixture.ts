import type { Row } from "../../data/types";
import type { SqlBlock } from "../../pages/types";

/**
 * The fence a waterfall binds: one bridge step per row, already ordered by
 * the column the page sorts on. `kind` marks the bars that stand on their own
 * (`total`); every other row is a change against the running total.
 */
export const REVENUE_BRIDGE: SqlBlock = {
  name: "revenue_bridge",
  sql: "select bridge_order, stage, amount, kind from bridge order by bridge_order",
};

/** Q1's total, four moves, and the 1,464,000 they land on. */
export const BRIDGE_ROWS: Row[] = [
  { bridge_order: 1, stage: "Q1 revenue", amount: 1_200_000, kind: "total" },
  { bridge_order: 2, stage: "New customers", amount: 264_000, kind: "change" },
  { bridge_order: 3, stage: "Expansion", amount: 132_000, kind: "change" },
  { bridge_order: 4, stage: "Contraction", amount: -48_000, kind: "change" },
  { bridge_order: 5, stage: "Churn", amount: -84_000, kind: "change" },
];

/** `BRIDGE_ROWS` without a fall, so the key row has no Decrease to name. */
export const RISING_BRIDGE_ROWS: Row[] = BRIDGE_ROWS.filter(
  (row) => Number(row.amount) >= 0,
);

/** The option fields a waterfall's stories and unit tests read back. */
export interface WaterfallOptionProbe {
  readonly grid?: readonly { readonly top?: number }[];
  readonly xAxis?: readonly {
    readonly type?: string;
    readonly data?: readonly unknown[];
  }[];
  readonly yAxis?: readonly {
    readonly min?: number;
    readonly position?: string;
  }[];
  readonly series?: readonly {
    readonly type?: string;
    readonly data?: readonly unknown[];
    readonly clip?: boolean;
    readonly encode?: { readonly x?: number; readonly y?: readonly number[] };
  }[];
  readonly tooltip?: readonly { readonly formatter?: unknown }[];
  readonly aria?: {
    readonly label?: { readonly description?: string };
  };
}
