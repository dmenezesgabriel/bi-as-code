import type { Row } from "../../data/types";
import type { SqlBlock } from "../../pages/types";

/**
 * The `session_flow` fence its canned rows the treemap and sankey tests and
 * stories share: one row per channel and checkout stage, the shape the demo
 * page's `checkout` table answers. Both charts bind the same fence — the
 * treemap names rectangles by `stage` under the optional `channel` band, the
 * sankey draws the flow from `channel` to `stage`.
 */

export const SESSION_FLOW: SqlBlock = {
  name: "session_flow",
  sql: "select channel, stage, sessions from checkout",
};

/** Direct: 7,620 · Marketplace: 5,810 · Partner: 2,600 — 16,030 sessions. */
export const SESSION_FLOW_ROWS: Row[] = [
  { channel: "Direct", stage: "Visited site", sessions: 4200 },
  { channel: "Direct", stage: "Viewed a product", sessions: 2100 },
  { channel: "Direct", stage: "Added to cart", sessions: 900 },
  { channel: "Direct", stage: "Purchased", sessions: 420 },
  { channel: "Marketplace", stage: "Visited site", sessions: 3600 },
  { channel: "Marketplace", stage: "Viewed a product", sessions: 1500 },
  { channel: "Marketplace", stage: "Added to cart", sessions: 520 },
  { channel: "Marketplace", stage: "Purchased", sessions: 190 },
  { channel: "Partner", stage: "Visited site", sessions: 1500 },
  { channel: "Partner", stage: "Viewed a product", sessions: 700 },
  { channel: "Partner", stage: "Added to cart", sessions: 280 },
  { channel: "Partner", stage: "Purchased", sessions: 120 },
];

/** The stages in the fence's `order by` sequence, one per treemap band. */
export const SESSION_STAGES = [
  "Visited site",
  "Viewed a product",
  "Added to cart",
  "Purchased",
] as const;

/** Every treemap leaf dropped: a null category, then a non-numeric measure. */
export const DROPPED_TREEMAP_ROWS: Row[] = [
  { channel: "Direct", stage: null, sessions: 4200 },
  { channel: "Direct", stage: "Purchased", sessions: "x" },
];

/** Every flow dropped: a null target, then a non-numeric measure. */
export const DROPPED_FLOW_ROWS: Row[] = [
  { channel: "Direct", stage: null, sessions: 4200 },
  { channel: "Marketplace", stage: "Purchased", sessions: "x" },
];

/** One rectangle, or a parent band carrying its children. */
export interface TreemapDatum {
  readonly name?: string;
  readonly value?: number;
  readonly children?: readonly TreemapDatum[];
  readonly itemStyle?: { readonly color?: string };
}

/** The tree a treemap's live option holds, as its tests read it back. */
export interface TreemapOptionProbe {
  /** The applied option keeps one entry per tooltip component. */
  readonly tooltip?: readonly { readonly formatter?: unknown }[];
  readonly series?: readonly {
    readonly type?: string;
    readonly roam?: boolean;
    readonly nodeClick?: boolean;
    readonly breadcrumb?: { readonly show?: boolean };
    readonly upperLabel?: { readonly show?: boolean };
    readonly label?: {
      readonly formatter?: (param: {
        readonly name?: string;
        readonly value?: number;
      }) => string;
    };
    readonly data?: readonly TreemapDatum[];
  }[];
}

/** One sankey node or link, as an engine tooltip/label param carries it. */
export interface SankeyLinkProbe {
  readonly source?: string;
  readonly target?: string;
  readonly value?: number;
}

/** The graph a sankey's live option holds, as its tests read it back. */
export interface SankeyOptionProbe {
  /** The applied option keeps one entry per tooltip component. */
  readonly tooltip?: readonly { readonly formatter?: unknown }[];
  readonly series?: readonly {
    readonly type?: string;
    readonly layoutIterations?: number;
    readonly lineStyle?: { readonly color?: string };
    readonly emphasis?: { readonly focus?: string };
    readonly label?: {
      readonly show?: boolean;
      readonly formatter?: (param: { readonly name?: string }) => string;
    };
    readonly edgeLabel?: {
      readonly show?: boolean;
      readonly formatter?: (param: {
        readonly data?: SankeyLinkProbe;
      }) => string;
    };
    readonly data?: readonly {
      readonly name?: string;
      readonly itemStyle?: { readonly color?: string };
    }[];
    readonly links?: readonly SankeyLinkProbe[];
  }[];
}
