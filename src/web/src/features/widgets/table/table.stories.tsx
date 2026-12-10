import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import { FakeDuckDb } from "../../data/fake-duckdb";
import type { Row } from "../../data/types";
import { FakeFilterUrlPort } from "../../filters/fake-url-port";
import {
  failingData,
  pendingData,
  withCleanColumnLayouts,
  withFilteredData,
  withPageFilters,
  withQueryData,
} from "../../../../.storybook/decorators";
import { Column } from "./column";
import { downloadedCsvLines } from "./csv-download-lines";
import {
  expectErrorAlert,
  expectLoadingTableFace,
} from "../state-plays.fixture";
import { Table } from "./table";
import type { TableProps } from "./types";
import type { SqlBlock } from "../../pages/types";

const ORDERS: SqlBlock = { name: "orders", sql: "select * from orders" };

/** Twenty rows so the default pageSize of 10 produces a two-page pager. */
function fakeDb(rows: Row[]): FakeDuckDb {
  const db = new FakeDuckDb();
  db.rows = rows;
  return db;
}

/** The rendered column headers, left to right, equal `expected`. */
async function expectHeaders(
  canvas: { getAllByRole: (role: string) => HTMLElement[] },
  expected: string[],
): Promise<void> {
  const headers = canvas.getAllByRole("columnheader");
  await expect(headers.map((th) => th.textContent)).toEqual(expected);
}

const meta = {
  title: "Widgets/Table",
  component: Table,
  args: { data: "orders" },
  decorators: [withCleanColumnLayouts],
} satisfies Meta<TableProps>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The authored shape: `data` names a sql fence, the registry result
 * renders sortable and paginated. */
export const Success: Story = {
  decorators: [
    withQueryData(
      [ORDERS],
      fakeDb(
        Array.from({ length: 20 }, (_, i) => ({
          region: `Region ${i + 1}`,
          orders: 200 - i * 7,
        })),
      ),
    ),
  ],
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("table")).toBeVisible();
    await expect(canvas.getByText("Page 1 of 2 · 20 rows")).toBeInTheDocument();
  },
};

const SPECIES_BY_ISLAND: Row[] = [
  {
    species: "Adelie",
    island: "Biscoe",
    penguins: 1044,
    avg_body_mass_g: 3709.7,
  },
  {
    species: "Gentoo",
    island: "Biscoe",
    penguins: 1237,
    avg_body_mass_g: 5076,
  },
];

/** With no children every column shows in query order, headers in title case
 * (`avg_body_mass_g` reads "Avg Body Mass G"), numbers grouped with no
 * decimals. */
export const EveryColumn: Story = {
  decorators: [withQueryData([ORDERS], fakeDb(SPECIES_BY_ISLAND))],
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("table")).toBeVisible();
    await expectHeaders(canvas, [
      "Species",
      "Island",
      "Penguins",
      "Avg Body Mass G",
    ]);
    await expect(canvas.getByRole("cell", { name: "1,044" })).toBeVisible();
  },
};

/** The one Download button under a table saves every row as a CSV: the
 * column titles on screen, then the raw values, not the grouped display text. */
export const Download: Story = {
  decorators: [withQueryData([ORDERS], fakeDb(SPECIES_BY_ISLAND))],
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("table")).toBeVisible();
    await expect(
      canvas.getAllByRole("button", { name: "Download CSV" }),
    ).toHaveLength(1);
    const lines = await downloadedCsvLines(() =>
      userEvent.click(canvas.getByRole("button", { name: "Download CSV" })),
    );
    await expect(lines[0]).toBe("Species,Island,Penguins,Avg Body Mass G");
    await expect(lines[1]).toBe("Adelie,Biscoe,1044,3709.7");
    await expect(lines).toHaveLength(3);
  },
};

/** Only the listed `<Column>`s show, in the order listed. */
export const ChooseColumns: Story = {
  args: {
    children: [
      <Column key="island" id="island" />,
      <Column key="species" id="species" />,
      <Column key="penguins" id="penguins" />,
    ],
  },
  decorators: [withQueryData([ORDERS], fakeDb(SPECIES_BY_ISLAND))],
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("table")).toBeVisible();
    await expectHeaders(canvas, ["Island", "Species", "Penguins"]);
  },
};

/** `title` replaces a column's header text; a column without one keeps its
 * title-cased name. */
export const ColumnHeaders: Story = {
  args: {
    children: [
      <Column key="species" id="species" />,
      <Column key="avg" id="avg_body_mass_g" title="Average body mass (g)" />,
    ],
  },
  decorators: [withQueryData([ORDERS], fakeDb(SPECIES_BY_ISLAND))],
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("table")).toBeVisible();
    await expectHeaders(canvas, ["Species", "Average body mass (g)"]);
  },
};

const ISLAND_SHARE: Row[] = [
  { island: "Biscoe", penguins: 2281, share: 0.4912 },
  { island: "Dream", penguins: 1837, share: 0.3956 },
];

/** `num0` fixes zero decimals and `pct1` one: 0.4912 reads `49.1%`. */
export const NumberFormats: Story = {
  args: {
    children: [
      <Column key="island" id="island" />,
      <Column key="penguins" id="penguins" fmt="num0" />,
      <Column key="share" id="share" fmt="pct1" title="Share of penguins" />,
    ],
  },
  decorators: [withQueryData([ORDERS], fakeDb(ISLAND_SHARE))],
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("cell", { name: "49.1%" }),
    ).toBeVisible();
    await expect(canvas.getByRole("cell", { name: "2,281" })).toBeVisible();
    await expect(
      canvas.getByRole("columnheader", { name: /Share of penguins/ }),
    ).toBeVisible();
  },
};

/** A DATE column arrives as UTC-midnight `Date`s: unformatted it reads
 * `yyyy-mm-dd`, under `fmt="longdate"` with the month spelled out — the same
 * day on every viewer's clock. */
export const Dates: Story = {
  args: {
    children: [
      <Column key="ordered" id="ordered" />,
      <Column key="shipped" id="shipped" fmt="longdate" />,
    ],
  },
  decorators: [
    withQueryData(
      [ORDERS],
      fakeDb([
        {
          ordered: new Date(Date.UTC(2015, 2, 15)),
          shipped: new Date(Date.UTC(2015, 2, 18)),
        },
      ]),
    ),
  ],
  play: async ({ canvas }) => {
    const table = await canvas.findByRole("table");
    await expect(table).toHaveTextContent("2015-03-15");
    await expect(table).toHaveTextContent("March 18, 2015");
  },
};

/** A `data` value no ```sql fence declares renders the named alert —
 * the page around it is untouched. */
export const UnknownName: Story = {
  args: { data: "ghost" },
  decorators: [withQueryData([ORDERS], fakeDb([{ n: 1 }]))],
  play: async ({ canvas }) => {
    const alert = await canvas.findByRole("alert");
    await expect(alert).toHaveTextContent("ghost");
    await expect(canvas.queryByRole("table")).toBeNull();
  },
};

/** While the query is in flight the skeleton stands in for the table. */
export const Loading: Story = {
  decorators: pendingData([ORDERS]),
  play: expectLoadingTableFace,
};

/** The query's own failure surfaces inline, naming the block. */
export const QueryError: Story = {
  decorators: failingData(
    [ORDERS],
    "Catalog Error: Table orders does not exist",
  ),
  play: expectErrorAlert("orders", "does not exist"),
};

/** `filters="region"` wraps the fence's sql with the page filter's bound
 * predicate — `?region=West` seeds the filter, the table shows West only. */
export const Filtered: Story = {
  args: { data: "orders", filters: "region" },
  decorators: [
    withFilteredData(
      [ORDERS],
      [
        { region: "West", orders: 140 },
        { region: "North", orders: 120 },
      ],
      "region",
      "West",
    ),
  ],
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("table")).toBeVisible();
    await expect(canvas.getAllByRole("cell", { name: "West" })).toHaveLength(1);
    await expect(canvas.queryByRole("cell", { name: "North" })).toBeNull();

    // The download holds the narrowed result: the header and the West row
    // the filter kept, never the row it removed.
    const lines = await downloadedCsvLines(() =>
      userEvent.click(canvas.getByRole("button", { name: "Download CSV" })),
    );
    await expect(lines).toHaveLength(2);
    await expect(lines[1]).toBe("West,140");
  },
};

const CHANNEL_ORDERS: Row[] = [
  { region: "West", channel: "web", orders: 140 },
  { region: "West", channel: "store", orders: 60 },
  { region: "North", channel: "web", orders: 120 },
];

/** A list in `filters` narrows by every filter at once: `?region=West` and
 * `?channel=web` keep only the row that matches both. */
export const FilteredByTwo: Story = {
  args: { data: "orders", filters: ["region", "channel"] },
  decorators: [
    withQueryData(
      [ORDERS],
      FakeDuckDb.withRowsWhen(CHANNEL_ORDERS, (sql) =>
        sql.includes('"region" = ?') && sql.includes('"channel" = ?')
          ? CHANNEL_ORDERS.slice(0, 1)
          : null,
      ),
    ),
    withPageFilters(new FakeFilterUrlPort("?region=West&channel=web")),
  ],
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("cell", { name: "140" }),
    ).toBeVisible();
    await expect(canvas.getAllByRole("row")).toHaveLength(2);
    await expect(canvas.queryByRole("cell", { name: "store" })).toBeNull();
  },
};

/** A query that returns no rows shows its empty state — `0 rows`, no table,
 * and no `Download CSV` button over a result that holds nothing. */
export const Empty: Story = {
  decorators: [withQueryData([ORDERS], fakeDb([]))],
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("0 rows")).toBeVisible();
    await expect(canvas.queryByRole("table")).toBeNull();
    await expect(
      canvas.queryByRole("button", { name: "Download CSV" }),
    ).toBeNull();
  },
};

/** `pageSize` is author-controlled: four rows a page over a 6-row result. */
export const SmallPageSize: Story = {
  args: { data: "orders", pageSize: 4 },
  decorators: [
    withQueryData(
      [ORDERS],
      fakeDb(Array.from({ length: 6 }, (_, i) => ({ n: i + 1 }))),
    ),
  ],
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText("Page 1 of 2 · 6 rows"),
    ).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Next page" }));
    await expect(canvas.getByText("Page 2 of 2 · 6 rows")).toBeVisible();
  },
};

const REVENUE: Row[] = [
  { region: "West", revenue: 6100, share: 0.394 },
  { region: "North", revenue: 4800, share: 0.31 },
  { region: "South", revenue: 3700, share: 0.296 },
];

/** `<Column>` children show only the listed columns, in listed order, each
 * with its `fmt` and `title` — the column `region` is left out. */
export const ColumnChildren: Story = {
  args: {
    children: [
      <Column key="share" id="share" fmt="pct1" title="Share" />,
      <Column key="revenue" id="revenue" fmt="usd" title="Revenue" />,
    ],
  },
  decorators: [withQueryData([ORDERS], fakeDb(REVENUE))],
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("table")).toBeVisible();
    await expectHeaders(canvas, ["Share", "Revenue"]);
    await expect(canvas.getByRole("cell", { name: "$6k" })).toBeVisible();
    await expect(canvas.queryByRole("cell", { name: "West" })).toBeNull();
  },
};

/** A `<Column id>` the result lacks renders one alert naming the columns
 * that do exist. */
export const UnknownColumn: Story = {
  args: { children: [<Column key="revnue" id="revnue" />] },
  decorators: [withQueryData([ORDERS], fakeDb(REVENUE))],
  play: async ({ canvas }) => {
    const alert = await canvas.findByRole("alert");
    await expect(alert).toHaveTextContent("available: region, revenue, share");
    await expect(canvas.queryByRole("table")).toBeNull();
  },
};

/** A `fmt` the column's values cannot take renders the format error inline. */
export const BadFormat: Story = {
  args: { children: [<Column key="region" id="region" fmt="usd" />] },
  decorators: [withQueryData([ORDERS], fakeDb(REVENUE))],
  play: async ({ canvas }) => {
    const alert = await canvas.findByRole("alert");
    await expect(alert).toHaveTextContent('fmt="usd"');
  },
};

const COLUMN_ROWS: Row[] = [
  { region: "West", orders: 140 },
  { region: "East", orders: 98 },
];

function columnDb(): FakeDuckDb {
  return fakeDb(COLUMN_ROWS);
}

/** The `Columns` menu lists every column with a checkbox and two move
 * buttons, and `Select all` is checked while nothing is hidden. */
export const ColumnsMenuOpen: Story = {
  decorators: [withQueryData([ORDERS], columnDb())],
  play: async ({ canvas }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: "Columns" }),
    );
    const menu = within(document.body);
    await expect(
      await menu.findByRole("checkbox", { name: "Region" }),
    ).toBeChecked();
    await expect(menu.getByRole("checkbox", { name: "Orders" })).toBeChecked();
    await expect(
      menu.getByRole("checkbox", { name: "Select all columns" }),
    ).toBeChecked();
  },
};

/** Hiding a column drops it from the header and the rows, and the trigger
 * counts it while the layout differs from the authored columns. */
export const HiddenColumn: Story = {
  decorators: [withQueryData([ORDERS], columnDb())],
  play: async ({ canvas }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: "Columns" }),
    );
    const menu = within(document.body);
    await userEvent.click(
      await menu.findByRole("checkbox", { name: "Orders" }),
    );

    await expect(
      canvas.queryByRole("columnheader", { name: "Orders" }),
    ).toBeNull();
    await expect(
      canvas.getByRole("columnheader", { name: "Region" }),
    ).toBeVisible();
    await expect(
      canvas.getByRole("button", { name: "Columns" }),
    ).toHaveTextContent("1");
  },
};

/** The move buttons reorder the rendered columns without a query. */
export const ReorderedColumns: Story = {
  decorators: [withQueryData([ORDERS], columnDb())],
  play: async ({ canvas }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: "Columns" }),
    );
    const menu = within(document.body);
    await userEvent.click(
      await menu.findByRole("button", { name: "Move Orders up" }),
    );

    await expectHeaders(canvas, ["Orders", "Region"]);
  },
};

/** With every column hidden the table offers one click back to all of them. */
export const AllColumnsHidden: Story = {
  decorators: [withQueryData([ORDERS], columnDb())],
  play: async ({ canvas }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: "Columns" }),
    );
    const menu = within(document.body);
    await userEvent.click(
      await menu.findByRole("checkbox", { name: "Select all columns" }),
    );
    await expect(canvas.getByText("No columns shown.")).toBeVisible();

    await userEvent.click(
      canvas.getByRole("button", { name: "Show all columns" }),
    );
    await expectHeaders(canvas, ["Region", "Orders"]);
  },
};

/** A column resizes from the keyboard: the divider is focusable, an arrow
 * widens it, and the table switches to fixed layout so its neighbours hold. */
export const ResizedColumn: Story = {
  decorators: [withQueryData([ORDERS], columnDb())],
  play: async ({ canvas }) => {
    const divider = await canvas.findByRole("separator", {
      name: "Resize Orders column",
    });
    divider.focus();
    await userEvent.keyboard("{ArrowRight}");

    const table = canvas.getByRole("table");
    await expect(table).toHaveClass("table-fixed");
    await expect(table.querySelectorAll("col")[1]).toHaveStyle({
      width: "76px",
    });
    await expect(divider).toHaveAttribute("aria-valuenow", "76");
  },
};

const WEEK_REGION: Row[] = [
  { week: "2026-01-05", region: "North", orders: 3 },
  { week: "2026-01-05", region: "South", orders: 2 },
  { week: "2026-01-05", region: "North", orders: 4 },
  { week: "2026-01-12", region: "West", orders: 7 },
];

/** `pivot` turns the column's values into columns and sums `value` in each
 * row-key cell; an unobserved combination reads `0`. */
export const Pivoted: Story = {
  args: { data: "orders", pivot: "region", value: "orders" },
  decorators: [withQueryData([ORDERS], fakeDb(WEEK_REGION))],
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("table")).toBeVisible();
    await expectHeaders(canvas, ["Week", "North", "South", "West"]);
    const first = canvas.getAllByRole("row")[1]!;
    await expect(
      within(first)
        .getAllByRole("cell")
        .map((cell) => cell.textContent),
    ).toEqual(["2026-01-05", "7", "2", "0"]);
  },
};

/** `agg="count"` counts the non-null measure values per cell instead of
 * summing them. */
export const PivotedCount: Story = {
  args: { data: "orders", pivot: "region", value: "orders", agg: "count" },
  decorators: [withQueryData([ORDERS], fakeDb(WEEK_REGION))],
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("table")).toBeVisible();
    const first = canvas.getAllByRole("row")[1]!;
    await expect(
      within(first)
        .getAllByRole("cell")
        .map((cell) => cell.textContent),
    ).toEqual(["2026-01-05", "2", "1", "0"]);
  },
};

/** The docs page's penguin counts: one row per species, sex and island, so a
 * pivot over `island` folds sex into the cell. */
const PENGUINS_BY_ISLAND: Row[] = [
  { species: "Adelie", island: "Biscoe", sex: "male", penguins: 22 },
  { species: "Adelie", island: "Biscoe", sex: "female", penguins: 18 },
  { species: "Adelie", island: "Dream", sex: "male", penguins: 11 },
  { species: "Chinstrap", island: "Dream", sex: "male", penguins: 34 },
  { species: "Chinstrap", island: "Torgersen", sex: "female", penguins: 5 },
  { species: "Gentoo", island: "Biscoe", sex: "female", penguins: 41 },
];

/** A pivot over the docs' penguin counts: `<Column>` names the one row key,
 * the islands become sorted columns, and each cell sums the measure — an
 * unobserved combination reads `0`. */
export const PivotIsland: Story = {
  args: {
    data: "orders",
    pivot: "island",
    value: "penguins",
    children: [<Column key="species" id="species" />],
  },
  decorators: [withQueryData([ORDERS], fakeDb(PENGUINS_BY_ISLAND))],
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("table")).toBeVisible();
    await expectHeaders(canvas, ["Species", "Biscoe", "Dream", "Torgersen"]);
    const first = canvas.getAllByRole("row")[1]!;
    await expect(
      within(first)
        .getAllByRole("cell")
        .map((cell) => cell.textContent),
    ).toEqual(["Adelie", "40", "11", "0"]);
  },
};

/** `<Column>` children name the pivot's row keys, so a query column that
 * only feeds a filter (`order_date`) stays out of the table, and daily rows
 * sum into one cell per written key. */
const ORDER_LOG: Row[] = [
  { order_date: "2026-07-06", week: "2026-07-06", region: "North", orders: 14 },
  { order_date: "2026-07-08", week: "2026-07-06", region: "North", orders: 5 },
  { order_date: "2026-07-06", week: "2026-07-06", region: "South", orders: 8 },
];

export const PivotedRowKeys: Story = {
  args: {
    data: "orders",
    pivot: "region",
    value: "orders",
    children: [<Column key="week" id="week" title="Trading week" />],
  },
  decorators: [withQueryData([ORDERS], fakeDb(ORDER_LOG))],
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("table")).toBeVisible();
    await expectHeaders(canvas, ["Trading week", "North", "South"]);
    const first = canvas.getAllByRole("row")[1]!;
    await expect(
      within(first)
        .getAllByRole("cell")
        .map((cell) => cell.textContent),
    ).toEqual(["2026-07-06", "19", "8"]);
  },
};

/** A pivot column the result lacks renders one alert naming the columns
 * that do exist. */
export const PivotMissingColumn: Story = {
  args: { data: "orders", pivot: "regionn", value: "orders" },
  decorators: [withQueryData([ORDERS], fakeDb(WEEK_REGION))],
  play: async ({ canvas }) => {
    const alert = await canvas.findByRole("alert");
    await expect(alert).toHaveTextContent(
      'column "regionn" is not in the result — available: week, region, orders',
    );
    await expect(canvas.queryByRole("table")).toBeNull();
  },
};

/** More than 100 distinct pivot values renders the limit alert instead of a
 * silently reshaped table; the filter suggestion names the column. */
export const PivotTooManyValues: Story = {
  args: { data: "orders", pivot: "region", value: "orders" },
  decorators: [
    withQueryData(
      [ORDERS],
      fakeDb(
        Array.from({ length: 101 }, (_, i) => ({
          week: "w1",
          region: `Region ${i + 1}`,
          orders: 1,
        })),
      ),
    ),
  ],
  play: async ({ canvas }) => {
    const alert = await canvas.findByRole("alert");
    await expect(alert).toHaveTextContent(
      '101 distinct "region" values exceed the 100-column pivot limit',
    );
  },
};

/** A query that returns no rows keeps the shared empty state, not a pivot
 * error — there is nothing to validate against. */
export const PivotedEmpty: Story = {
  args: { data: "orders", pivot: "region", value: "orders" },
  decorators: [withQueryData([ORDERS], fakeDb([]))],
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("0 rows")).toBeVisible();
    await expect(canvas.queryByRole("table")).toBeNull();
    await expect(canvas.queryByRole("alert")).toBeNull();
  },
};
