import type { Row } from "../../data/types";
import type { SqlBlock } from "../../pages/types";
import { FakeDuckDb } from "../../data/fake-duckdb";
import { dbSelectable } from "./series-chart.fixture";

/**
 * The `radial_stages` fence its canned rows the radar and polar tests and
 * stories share: one row per channel and checkout stage, the shape the demo
 * page's `session_flow` block answers. Both charts bind the same fence — the
 * radar draws one polygon per channel across the stages, the polar one bar
 * series per channel at each angle.
 */

export const RADIAL_STAGES: SqlBlock = {
  name: "radial_stages",
  sql: "select channel, stage, sessions from checkout",
};

/** Four stages in the query's order, three channels, a falling measure. */
export const RADIAL_STAGE_ROWS: Row[] = [
  { channel: "Direct", stage: "Visited", sessions: 4200 },
  { channel: "Direct", stage: "Cart", sessions: 1800 },
  { channel: "Direct", stage: "Checkout", sessions: 720 },
  { channel: "Direct", stage: "Paid", sessions: 420 },
  { channel: "Marketplace", stage: "Visited", sessions: 3100 },
  { channel: "Marketplace", stage: "Cart", sessions: 1250 },
  { channel: "Marketplace", stage: "Checkout", sessions: 480 },
  { channel: "Marketplace", stage: "Paid", sessions: 260 },
  { channel: "Partner", stage: "Visited", sessions: 1500 },
  { channel: "Partner", stage: "Cart", sessions: 620 },
  { channel: "Partner", stage: "Checkout", sessions: 260 },
  { channel: "Partner", stage: "Paid", sessions: 120 },
];

/** The stages in the fence's order, one per radar indicator or polar angle. */
export const RADIAL_STAGE_CATEGORIES = [
  "Visited",
  "Cart",
  "Checkout",
  "Paid",
] as const;

/** One consumer row per channel — a legend toggle narrows this list. */
const RADIAL_CONSUMER_ROWS: Row[] = [
  { channel: "Direct", amount: 1 },
  { channel: "Marketplace", amount: 1 },
  { channel: "Partner", amount: 1 },
];

/** The column bindings both radial stories declare. */
export const RADIAL_BINDINGS = {
  data: "radial_stages",
  category: "stage",
  value: "sessions",
} as const;

/**
 * The cross-filter scene: the chart's fence answers with every channel row,
 * the `opts` consumer with one row per channel, and a wrapped `channel IN
 * (?, …)` query with only the rows its clause names.
 *
 * @example
 * renderWithRegistry(<><RadarChart … /><ChannelRows /></>, { db: dbRadial(), blocks: [RADIAL_STAGES, OPTS] });
 */
export function dbRadial(): FakeDuckDb {
  return dbSelectable("channel", RADIAL_STAGE_ROWS, RADIAL_CONSUMER_ROWS);
}

/** One polygon, as a radar's live option holds it. */
export interface RadarDatumProbe {
  readonly name?: string;
  readonly value?: readonly number[];
  readonly color?: string;
  readonly itemStyle?: { readonly color?: string };
  readonly lineStyle?: { readonly color?: string };
  readonly areaStyle?: { readonly opacity?: number };
}

/** The grid, polygons and legend a radar's live option holds. */
export interface RadarOptionProbe {
  /** `getOption` normalizes the grid to one entry per radar component. */
  readonly radar?: readonly {
    readonly indicator?: readonly {
      readonly name?: string;
      readonly max?: number;
    }[];
    readonly shape?: string;
  }[];
  readonly series?: readonly {
    readonly type?: string;
    readonly label?: {
      readonly show?: boolean;
      readonly formatter?: (param: { readonly value?: unknown }) => string;
    };
    readonly data?: readonly RadarDatumProbe[];
  }[];
  readonly legend?: readonly {
    readonly selected?: Readonly<Record<string, boolean>>;
  }[];
  readonly tooltip?: readonly { readonly formatter?: unknown }[];
}

/** Every polygon's name, in the order the radar draws them. */
export function polygonNames(
  option: RadarOptionProbe,
): readonly (string | undefined)[] {
  return option.series?.[0]?.data?.map((datum) => datum.name) ?? [];
}

/** One polygon's paint, by channel name — the applied option's own colour. */
export function polygonColour(
  option: RadarOptionProbe,
  name: string,
): string | undefined {
  const datum = option.series?.[0]?.data?.find((entry) => entry.name === name);
  return datum?.color ?? datum?.itemStyle?.color;
}
