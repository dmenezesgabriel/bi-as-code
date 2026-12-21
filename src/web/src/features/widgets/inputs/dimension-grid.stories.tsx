import type { Decorator, Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { FakeDuckDb } from "../../data/fake-duckdb";
import type { Row } from "../../data/types";
import { FakeFilterUrlPort } from "../../filters/fake-url-port";
import type { SqlBlock } from "../../pages/types";
import {
  failingData,
  pendingData,
  withPageFilters,
  withQueryData,
} from "../../../../.storybook/decorators";
import { Table } from "../table/table";
import { DimensionGrid } from "./dimension-grid";
import type { DimensionGridProps } from "./types";

/**
 * The grid's stories drive the real filter, the real per-column queries and
 * a fake DuckDB: the fence answers with its own rows (what auto-detection
 * reads), each column's aggregate with that column's rows.
 */

const LINES: SqlBlock = {
  name: "lines",
  sql: "select region, channel, amount from order_lines",
};

const FENCE_ROWS: Row[] = [
  { region: "West", channel: "Direct", amount: 40 },
  { region: "North", channel: "Direct", amount: 25 },
  { region: "South", channel: "Organic", amount: 15 },
  { region: "East", channel: "Partner", amount: 9 },
];

const REGION_COLUMN: Row[] = [
  { dimension_value: "West", metric_value: 46 },
  { dimension_value: "North", metric_value: 25 },
  { dimension_value: "South", metric_value: 15 },
  { dimension_value: "East", metric_value: 9 },
];

/** Only the West rows' channels — what the other column answers under a pick. */
const WEST_CHANNELS: Row[] = [
  { dimension_value: "Direct", metric_value: 40 },
  { dimension_value: "Partner", metric_value: 6 },
];

const CHANNEL_COLUMN: Row[] = [
  { dimension_value: "Direct", metric_value: 65 },
  { dimension_value: "Partner", metric_value: 15 },
  { dimension_value: "Organic", metric_value: 15 },
];

/** The fence's rows, and each column's rows narrowed by the picks already made. */
function gridDb(fenceRows: Row[] = FENCE_ROWS): FakeDuckDb {
  return FakeDuckDb.withRowsWhen(fenceRows, (sql, params) => {
    if (sql.includes('"region" as dimension_value')) return REGION_COLUMN;
    if (sql.includes('"channel" as dimension_value')) {
      return params.includes("West") ? WEST_CHANNELS : CHANNEL_COLUMN;
    }
    return null;
  });
}

/** The pinned case: a pick outside the top N arrives as its own row, below the top. */
function pinnedDb(): FakeDuckDb {
  return FakeDuckDb.withRowsWhen(FENCE_ROWS, (sql, params) => {
    if (sql.includes('"channel" as dimension_value')) return CHANNEL_COLUMN;
    if (!sql.includes('"region" as dimension_value')) return null;
    const top = REGION_COLUMN.slice(0, 2);
    return params.includes("East") ? [...top, REGION_COLUMN[3]!] : top;
  });
}

/** The narrowed case: the fence answers the table with the rows a pick leaves. */
function narrowedDb(): FakeDuckDb {
  return FakeDuckDb.withRowsWhen(FENCE_ROWS, (sql, params) => {
    if (sql.includes('"region" as dimension_value')) return REGION_COLUMN;
    if (sql.includes('"channel" as dimension_value')) {
      return params.includes("West") ? WEST_CHANNELS : CHANNEL_COLUMN;
    }
    return params.includes("West")
      ? FENCE_ROWS.filter((row) => row.region === "West")
      : FENCE_ROWS;
  });
}

/** The narrow story's port, read by its play to prove the URL write. */
const narrowedPort = new FakeFilterUrlPort("");

/** The grid's wiring, with a fresh URL port the story's play may read. */
function gridDecorators(
  port: FakeFilterUrlPort,
  db: FakeDuckDb = gridDb(),
): Decorator[] {
  return [withQueryData([LINES], db), withPageFilters(port)];
}

/** The picked story's port, read by its play to prove the URL write. */
const pickedPort = new FakeFilterUrlPort("");

const meta = {
  title: "Widgets/DimensionGrid",
  component: DimensionGrid,
  args: { id: "lines", data: "lines", title: "Order lines" },
} satisfies Meta<DimensionGridProps>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The authored shape: one column per detected dimension, each bar scaled to its top. */
export const Success: Story = {
  decorators: gridDecorators(new FakeFilterUrlPort("")),
  play: async ({ canvas }) => {
    const region = await canvas.findByRole("group", { name: "Region" });

    await expect(
      await within(region).findByRole("button", { name: /^West/ }),
    ).toBeVisible();
    await expect(canvas.getByRole("group", { name: "Channel" })).toBeVisible();
  },
};

/** A grid and a table naming its id: a pick narrows the table under the same value. */
export const Narrowed: Story = {
  decorators: [
    withQueryData([LINES], narrowedDb()),
    withPageFilters(narrowedPort),
  ],
  render: (args) => (
    <>
      <DimensionGrid {...args} />
      <Table data="lines" filters="lines" />
    </>
  ),
  play: async ({ canvas }) => {
    await expect(await canvas.findAllByRole("row")).toHaveLength(5);

    await userEvent.click(await canvas.findByRole("button", { name: /^West/ }));

    await waitFor(() => expect(canvas.getAllByRole("row")).toHaveLength(2));
    await expect(canvas.getByRole("row", { name: /West/ })).toBeVisible();
    expect(narrowedPort.written.at(-1)?.searchParams.get("lines")).toBe(
      '{"region":["West"]}',
    );
  },
};

/** A reader's pick: the value presses, the other column re-queries, the URL follows. */
export const Picked: Story = {
  decorators: gridDecorators(pickedPort),
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: /^West/ }));

    await expect(canvas.getByRole("button", { name: /^West/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(
      canvas.getByRole("button", { name: "Clear Region" }),
    ).toBeVisible();
    const channel = canvas.getByRole("group", { name: "Channel" });
    await waitFor(() =>
      expect(
        within(channel).queryByRole("button", { name: /^Organic/ }),
      ).toBeNull(),
    );
    expect(pickedPort.written.at(-1)?.searchParams.get("lines")).toBe(
      '{"region":["West"]}',
    );
  },
};

/** A pick restored from the URL: the param opens the page with that value pressed. */
export const Restored: Story = {
  decorators: gridDecorators(
    new FakeFilterUrlPort('?lines={"region":["West"]}'),
  ),
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("button", { name: /^West/ }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(
      canvas.getByRole("button", { name: "Clear Region" }),
    ).toBeVisible();
  },
};

/** A single-pick grid: a second click replaces the first value instead of adding it. */
export const Single: Story = {
  args: { multiple: false },
  decorators: gridDecorators(new FakeFilterUrlPort("")),
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: /^West/ }));
    await userEvent.click(
      await canvas.findByRole("button", { name: /^North/ }),
    );

    await expect(
      canvas.getByRole("button", { name: /^North/ }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(canvas.getByRole("button", { name: /^West/ })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  },
};

/** A pick outside the top N stays in its column, below the top values, still clearable. */
export const Pinned: Story = {
  args: { limit: 2 },
  decorators: gridDecorators(
    new FakeFilterUrlPort('?lines={"region":["East"]}'),
    pinnedDb(),
  ),
  play: async ({ canvas }) => {
    const region = await canvas.findByRole("group", { name: "Region" });

    await expect(
      await within(region).findByRole("button", { name: /^East/ }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(
      within(region).getByRole("button", { name: "Clear Region" }),
    ).toBeVisible();
  },
};

/** Authored dimensions: the grid groups by the named columns in the authored order. */
export const Authored: Story = {
  args: { dimensions: ["channel", "region"] },
  decorators: gridDecorators(new FakeFilterUrlPort("")),
  play: async ({ canvas }) => {
    const columns = await canvas.findAllByRole("group");

    expect(columns.map((column) => column.getAttribute("aria-label"))).toEqual([
      "Channel",
      "Region",
    ]);
  },
};

/** An authored metric and its format: every value shows the aggregate as `fmt` writes it. */
export const Measured: Story = {
  args: { metric: "sum(amount)", fmt: "usd" },
  decorators: gridDecorators(new FakeFilterUrlPort("")),
  play: async ({ canvas }) => {
    const west = await canvas.findByRole("button", { name: /^West/ });

    expect(west.textContent).toContain("$46");
  },
};

/** A fence whose rows offer no text column, and no authored dimensions: the grid says so. */
export const NoDimensions: Story = {
  decorators: gridDecorators(
    new FakeFilterUrlPort(""),
    FakeDuckDb.withRowsWhen([{ amount: 4 }, { amount: 7 }], () => null),
  ),
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText(/No dimensions detected/),
    ).toBeVisible();
  },
};

/** The loading face: one skeleton column per authored dimension while the fence answers. */
export const Loading: Story = {
  args: { dimensions: ["region", "channel"] },
  decorators: pendingData([LINES]),
};

/** The fence's failure, named in place of the grid. */
export const QueryError: Story = {
  decorators: failingData(
    [LINES],
    "Catalog Error: Table order_lines does not exist",
  ),
};
