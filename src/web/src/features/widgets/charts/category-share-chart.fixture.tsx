import type { ReactElement } from "react";
import { expect, waitFor } from "storybook/test";
import { FakeDuckDb } from "../../data/fake-duckdb";
import type { Row } from "../../data/types";
import { useFilteredQueryRows } from "../../filters/use-filtered-query-rows";
import type { SqlBlock } from "../../pages/types";
import {
  appliedOption,
  dbSelectable,
  legendToggle,
  readyHost,
} from "./series-chart.fixture";

/**
 * Named ```sql fences + canned rows the pie and funnel tests and stories
 * share: `channel_mix` mirrors the demo page's `channels` data and
 * `checkout_stages` a funnel's ordered stages. `FakeDuckDb` supplies the
 * rows; `data` binds to a fence by the name after the fence's language.
 */

export const CHANNEL_MIX: SqlBlock = {
  name: "channel_mix",
  sql: "select channel, orders from channels",
};

export const CHANNEL_ROWS: Row[] = [
  { channel: "Direct", orders: 163 },
  { channel: "Marketplace", orders: 113 },
  { channel: "Partner", orders: 79 },
];

export const CHECKOUT_STAGES: SqlBlock = {
  name: "checkout_stages",
  sql: "select stage, sessions from checkout",
};

export const STAGE_ROWS: Row[] = [
  { stage: "Visited", sessions: 1000 },
  { stage: "Added to cart", sessions: 420 },
  { stage: "Paid", sessions: 180 },
];

/** One `opts` row per channel — the consumer a legend toggle narrows. */
const CHANNEL_OPTS_ROWS: Row[] = CHANNEL_ROWS.map(({ channel }) => ({
  channel,
  amount: 1,
}));

/**
 * The cross-filter scene: the chart's fence answers with every channel row,
 * the `opts` consumer with one row per channel, and a wrapped `channel IN
 * (?, …)` query with only the rows its clause names.
 *
 * @example
 * renderWithRegistry(<><PieChart … /><ChannelRows /></>, { db: dbChannels(), blocks: [CHANNEL_MIX, OPTS] });
 */
export function dbChannels(): FakeDuckDb {
  return dbSelectable("channel", CHANNEL_ROWS, CHANNEL_OPTS_ROWS);
}

/**
 * A `filters="channel"` consumer probe — a legend toggle's published clause
 * reaches its wrapped query, so the row count it renders is the clause's
 * observable effect.
 */
export function ChannelRows(): ReactElement {
  const result = useFilteredQueryRows("opts", "channel");
  return (
    <output data-testid="channel-rows">
      {result?.status === "success" ? String(result.rows.length) : "-"}
    </output>
  );
}

/**
 * The cross-filter play both share charts' select story runs: a legend
 * toggle on `name` publishes the remaining categories, so the `channel`
 * consumer table loses that row while the publisher keeps every share and
 * holds the toggle; toggling back restores the consumer.
 *
 * @example
 * play: legendCrossfilterPlay(3, 3, "Marketplace")
 */
export function legendCrossfilterPlay(
  publisherSlices: number,
  consumerRows: number,
  name: string,
): ({ canvasElement }: { canvasElement: HTMLElement }) => Promise<void> {
  return async ({ canvasElement }) => {
    const host = await readyHost(canvasElement);
    const bodyRows = () => canvasElement.querySelectorAll("tbody tr").length;
    const tableText = () =>
      canvasElement.querySelector("tbody")?.textContent ?? "";
    await waitFor(() => expect(bodyRows()).toBe(consumerRows));

    legendToggle(host, name);
    await waitFor(() => expect(bodyRows()).toBe(consumerRows - 1));
    expect(tableText()).not.toContain(name);
    const option = await appliedOption<{
      series?: { data?: unknown[] }[];
      legend?: { selected?: Record<string, boolean> }[];
    }>(canvasElement);
    expect(option.series?.[0]?.data).toHaveLength(publisherSlices);
    expect(option.legend?.[0]?.selected?.[name]).toBe(false);

    legendToggle(host, name);
    await waitFor(() => expect(bodyRows()).toBe(consumerRows));
  };
}
