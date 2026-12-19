import type { Meta, StoryObj } from "@storybook/react-vite";
import { act } from "react";
import { expect, userEvent } from "storybook/test";
import { PrintModeProvider } from "../../chrome/print-mode";
import type { Row } from "../../data/types";
import { DataTable } from "./data-table";
import { downloadedCsvLines } from "./csv-download-lines";
import { resolveTableColumns } from "./table-columns";

const ROWS: Row[] = Array.from({ length: 39 }, (_, i) => ({
  week: `w${i + 1}`,
  region: ["West", "North", "South"][i % 3],
  orders: 100 - i,
}));

const meta: Meta<typeof DataTable> = {
  title: "Widgets/DataTable",
  component: DataTable,
  args: { rows: ROWS, pageSize: 10, downloadName: "weekly_trend" },
};

export default meta;

type Story = StoryObj<typeof DataTable>;

/** Over `pageSize` rows: first page shows 10, the pager reports position. */
export const Paginated: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole("row")).toHaveLength(11);
    await expect(canvas.getByText("Page 1 of 4 · 39 rows")).toBeVisible();
    // WCAG 2.2 SC 2.5.8: each adjacent pager button needs a 24×24 box.
    const pagerButtons = canvas.getAllByRole("button", { name: /page$/ });
    await expect(pagerButtons).toHaveLength(4);
    for (const button of pagerButtons) {
      const { width, height } = button.getBoundingClientRect();
      await expect({ width, height }).toEqual({ width: 24, height: 24 });
    }
    // The download button sits beside the pager at the same target size.
    const { width, height } = canvas
      .getByRole("button", { name: "Download CSV" })
      .getBoundingClientRect();
    await expect({ width, height }).toEqual({ width: 24, height: 24 });
  },
};

/** Header clicks cycle none → desc → asc → none with `aria-sort` tracking. */
export const SortCycle: Story = {
  play: async ({ canvas }) => {
    const header = canvas.getByRole("columnheader", { name: "Orders" });
    const button = canvas.getByRole("button", { name: "Orders" });
    await expect(header).toHaveAttribute("aria-sort", "none");

    await userEvent.click(button);
    await expect(header).toHaveAttribute("aria-sort", "descending");

    await userEvent.click(button);
    await expect(header).toHaveAttribute("aria-sort", "ascending");

    await userEvent.click(button);
    await expect(header).toHaveAttribute("aria-sort", "none");
  },
};

/** The pager steps through pages and clamps at the bounds. */
export const PagerNavigation: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Last page" }));
    await expect(canvas.getByText("Page 4 of 4 · 39 rows")).toBeVisible();
    await expect(
      canvas.getByRole("button", { name: "Next page" }),
    ).toBeDisabled();
    await expect(canvas.getAllByRole("row")).toHaveLength(10);
  },
};

/** One page of rows hides the pager entirely. */
export const SinglePage: Story = {
  args: { rows: ROWS.slice(0, 3) },
  play: async ({ canvas }) => {
    await expect(canvas.queryByText(/Page \d+ of \d+/)).toBeNull();
    // With no pager the download button still shows.
    await expect(
      canvas.getByRole("button", { name: "Download CSV" }),
    ).toBeVisible();
  },
};

/** Pointing at a row tints it, in the chrome's one rhythm. `userEvent`
 * dispatches pointer events without moving the browser's pointer, so `:hover`
 * itself cannot be asserted here — the tint's computed colour is asserted in
 * `test/e2e-browser/interaction-motion.spec.ts`, which hovers the real table.
 * What this story proves is the row's own rhythm, read off the element. */
export const RowRhythm: Story = {
  args: { rows: ROWS.slice(0, 3) },
  play: async ({ canvas }) => {
    const row = canvas.getAllByRole("row")[1];

    if (row === undefined) throw new Error("the table drew no data row");
    expect(getComputedStyle(row).transitionDuration).toBe("0.15s");
    expect(getComputedStyle(row).transitionProperty).toContain(
      "background-color",
    );
  },
};

/** The download holds every row, in the sort order the reader chose, not
 * just the page on screen. */
export const Download: Story = {
  play: async ({ canvas }) => {
    // desc then asc: the lowest `orders` row comes first.
    const lines = await downloadedCsvLines(async () => {
      await userEvent.click(canvas.getByRole("button", { name: "Orders" }));
      await userEvent.click(canvas.getByRole("button", { name: "Orders" }));
      await userEvent.click(
        canvas.getByRole("button", { name: "Download CSV" }),
      );
    });
    await expect(lines).toHaveLength(40);
    await expect(lines[1]).toBe("w39,South,62");
  },
};

/** An empty result is a state of its own, not a table with no rows. */
export const Empty: Story = {
  args: { rows: [] },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("0 rows")).toBeVisible();
    await expect(canvas.queryByRole("table")).toBeNull();
    await expect(
      canvas.queryByRole("button", { name: "Download CSV" }),
    ).toBeNull();
  },
};

const REVENUE: Row[] = [
  { region: "West", revenue: 6100, share: 0.394, note: null },
  { region: "North", revenue: 4800, share: 0.31, note: "flat" },
  { region: "South", revenue: 3700, share: 0.296, note: null },
];

/** Without `columns`, numbers render `num0` — grouped, no decimals — and
 * nulls render empty. */
export const FormattedNumbers: Story = {
  args: { rows: REVENUE },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("cell", { name: "6,100" })).toBeVisible();
    await expect(canvas.getAllByRole("cell", { name: "0" })).toHaveLength(3);
  },
};

/** `columns` picks, orders, titles and formats; `usd` scales against the
 * column's range so every cell reads in thousands. */
export const ChosenColumns: Story = {
  args: {
    rows: REVENUE,
    columns: resolveTableColumns(REVENUE, [
      { id: "revenue", fmt: "usd", title: "Revenue" },
      { id: "share", fmt: "pct1", title: "Share" },
      { id: "region", title: "Region" },
    ]),
  },
  play: async ({ canvas }) => {
    const headers = canvas.getAllByRole("columnheader");
    await expect(headers.map((th) => th.textContent)).toEqual([
      "Revenue",
      "Share",
      "Region",
    ]);
    await expect(canvas.getByRole("cell", { name: "$4k" })).toBeVisible();
    await expect(canvas.getByRole("cell", { name: "39.4%" })).toBeVisible();
  },
};

/** Without `columns`, snake_case result names read as title-cased words
 * (`id` upper-cased), and a capitalized SQL alias is kept as written. The
 * sort button is named by the same text. */
export const HumanizedHeaders: Story = {
  args: {
    rows: [
      {
        order_id: 1,
        order_date: "2026-07-06",
        pct_of_total: 0.4,
        "Revenue (USD)": 40,
      },
    ],
  },
  play: async ({ canvas }) => {
    const headers = canvas.getAllByRole("columnheader");
    await expect(headers.map((th) => th.textContent)).toEqual([
      "Order ID",
      "Order Date",
      "Pct of Total",
      "Revenue (USD)",
    ]);
    await userEvent.click(canvas.getByRole("button", { name: "Order ID" }));
    await expect(
      canvas.getByRole("columnheader", { name: "Order ID" }),
    ).toHaveAttribute("aria-sort", "descending");
  },
};

/** In a narrow container, every data cell stays one line and the table
 * scrolls inside its own box instead of breaking ids or dates at hyphens. */
export const NarrowValuesStayWhole: Story = {
  render: () => (
    <div className="w-[220px]">
      <DataTable
        downloadName="warehouse_orders"
        rows={[
          { order_id: "SO-1005", ordered_at: "2026-10-09", amount: "3,720" },
          { order_id: "SO-1007", ordered_at: "2026-10-14", amount: "2,210" },
        ]}
      />
    </div>
  ),
  play: async ({ canvas }) => {
    const table = canvas.getByRole("table");
    const scroller = table.parentElement;
    if (scroller === null) throw new Error("expected the table scroll box");
    await expect(getComputedStyle(scroller).overflowX).toBe("auto");
    await expect(scroller.scrollWidth).toBeGreaterThan(scroller.clientWidth);
    for (const cell of canvas.getAllByRole("cell")) {
      await expect(getComputedStyle(cell).whiteSpace).toBe("nowrap");
    }
    const firstRow = table.querySelector("tbody tr");
    if (firstRow === null) throw new Error("expected a data row");
    await expect(firstRow.getBoundingClientRect().height).toBeLessThan(40);
  },
};

/** A numeric column's header and every cell sit right — a leading null
 * included, since the column's first non-null cell decides — while text
 * stays left. Sorting swaps the glyph without moving the header's edge. */
export const NumericAlignment: Story = {
  args: {
    rows: [
      { region: "West", orders: null, revenue: 6100 },
      { region: "North", orders: 120, revenue: 4800 },
      { region: "South", orders: 95, revenue: 3700 },
    ],
  },
  play: async ({ canvas }) => {
    const alignOf = (element: Element) => getComputedStyle(element).textAlign;
    const [region, orders, revenue] = canvas.getAllByRole("columnheader");
    await expect([region!, orders!, revenue!].map(alignOf)).toEqual([
      "left",
      "right",
      "right",
    ]);
    const nullCell = canvas.getAllByRole("row")[1]!.querySelectorAll("td")[1]!;
    await expect(alignOf(nullCell)).toBe("right");
    const button = canvas.getByRole("button", { name: "Orders" });
    const idleRight = button.getBoundingClientRect().right;
    await userEvent.click(button);
    await expect(orders).toHaveAttribute("aria-sort", "descending");
    await expect(button.getBoundingClientRect().right).toBe(idleRight);
  },
};

/** On paper: every row of the result, a row count where the pager was, and
 * headers without their sort or resize controls. */
export const Print: Story = {
  decorators: [
    (Story) => (
      <PrintModeProvider>
        <Story />
      </PrintModeProvider>
    ),
  ],
  play: async ({ canvas }) => {
    await act(async () => {
      window.dispatchEvent(new Event("beforeprint"));
    });
    await expect(canvas.getAllByRole("row")).toHaveLength(ROWS.length + 1);
    await expect(canvas.getByText("39 rows")).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: "Next page" }),
    ).not.toBeInTheDocument();
    await expect(
      canvas.queryByRole("button", { name: "Download CSV" }),
    ).not.toBeInTheDocument();
  },
};
