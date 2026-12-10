import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fireEvent, userEvent, waitFor, within } from "storybook/test";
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
import { Table } from "./table";
import { TableFilter } from "./table-filter";
import type { TableFilterProps } from "./types";

const ORDERS: SqlBlock = { name: "orders", sql: "select * from orders" };

const ALL: Row[] = [
  { region: "West", amount: 42, ordered: new Date("2026-01-05") },
  { region: "North", amount: 40, ordered: new Date("2026-01-06") },
  { region: "West", amount: 45, ordered: new Date("2026-01-07") },
];

const WEST: Row[] = [ALL[0]!, ALL[2]!];

/** Serves the West rows once a `region IN (?)` clause wraps the fence. */
function regionDb(): FakeDuckDb {
  return FakeDuckDb.withRowsWhen(ALL, (sql) =>
    sql.includes('"region" IN (?)') ? WEST : null,
  );
}

/** Serves the 40–42 band once the `amount BETWEEN ? AND ?` predicate applies. */
function amountDb(): FakeDuckDb {
  return FakeDuckDb.withRowsWhen(ALL, (sql) =>
    sql.includes('"amount" BETWEEN ? AND ?') ? [ALL[0]!, ALL[1]!] : null,
  );
}

type Popup = ReturnType<typeof within>;

/** The popover portals under `document.body`, outside the story canvas. */
function popup(): Popup {
  return within(document.body);
}

function trigger(canvas: Popup): HTMLElement {
  return canvas.getByRole("button", { name: /^Filter orders/ });
}

/** The open popover, scoped away from a table's sort-header buttons. */
async function filterDialog(): Promise<Popup> {
  return within(await popup().findByRole("dialog"));
}

const CITIES = new FakeFilterUrlPort(
  `?orders_filter=${encodeURIComponent(
    JSON.stringify({
      conditions: [
        { column: "region", kind: "text", values: ["West", "North"] },
        { column: "amount", kind: "number", min: 40, max: 45 },
      ],
    }),
  )}`,
);

const meta = {
  title: "Widgets/TableFilter",
  component: TableFilter,
  args: { id: "orders_filter", data: "orders", title: "Filter orders" },
} satisfies Meta<TableFilterProps>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The authored shape: a `Filter orders` trigger with no applied condition. */
export const Default: Story = {
  decorators: [
    withQueryData([ORDERS], FakeDuckDb.withRows(ALL)),
    withPageFilters(new FakeFilterUrlPort("")),
  ],
  play: async ({ canvas }) => {
    await expect(trigger(canvas)).toBeEnabled();
    await expect(trigger(canvas)).toHaveAttribute("aria-expanded", "false");
    await expect(canvas.queryByRole("button", { name: /^Remove/ })).toBeNull();
  },
};

/** Opening the trigger lists the result's text, number and date columns. */
export const ChooseColumn: Story = {
  decorators: [
    withQueryData([ORDERS], FakeDuckDb.withRows(ALL)),
    withPageFilters(new FakeFilterUrlPort("")),
  ],
  play: async ({ canvas }) => {
    await userEvent.click(trigger(canvas));
    await expect(await popup().findByText("Filter by column")).toBeVisible();
    for (const column of ["Region", "Amount", "Ordered"]) {
      await expect(popup().getByRole("button", { name: column })).toBeVisible();
    }
  },
};

/** A text column's value checklist shows each distinct value with its count. */
export const TextValues: Story = {
  decorators: [
    withQueryData([ORDERS], FakeDuckDb.withRows(ALL)),
    withPageFilters(new FakeFilterUrlPort("")),
  ],
  play: async ({ canvas }) => {
    await userEvent.click(trigger(canvas));
    const dialog = await filterDialog();
    await userEvent.click(dialog.getByRole("button", { name: "Region" }));
    const west = dialog.getByRole("button", { name: /^West/ });
    await expect(west).toHaveTextContent("2");
    await expect(west).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(west);
    await expect(west).toHaveAttribute("aria-pressed", "true");
    await expect(dialog.getByText("1 selected")).toBeVisible();
  },
};

/** A filtered table: the applied chip, the narrowed rows and the row count. */
export const AppliedToTable: Story = {
  decorators: [
    withQueryData([ORDERS], regionDb()),
    withPageFilters(new FakeFilterUrlPort("")),
  ],
  render: (args) => (
    <>
      <TableFilter {...args} />
      <Table data="orders" filters="orders_filter" />
    </>
  ),
  play: async ({ canvas }) => {
    await waitFor(() => expect(canvas.getAllByRole("row")).toHaveLength(4));
    await userEvent.click(trigger(canvas));
    const dialog = await filterDialog();
    await userEvent.click(dialog.getByRole("button", { name: "Region" }));
    await userEvent.click(dialog.getByRole("button", { name: /^West/ }));
    await userEvent.click(dialog.getByRole("button", { name: "Apply" }));

    await expect(
      await canvas.findByRole("button", { name: "Remove Region filter" }),
    ).toBeVisible();
    await waitFor(() => expect(canvas.getAllByRole("row")).toHaveLength(3));
    await expect(canvas.getAllByText("West")).toHaveLength(2);
  },
};

/** A number column narrows to a minimum/maximum band. */
export const NumberRange: Story = {
  decorators: [
    withQueryData([ORDERS], amountDb()),
    withPageFilters(new FakeFilterUrlPort("")),
  ],
  play: async ({ canvas }) => {
    await userEvent.click(trigger(canvas));
    const dialog = await filterDialog();
    await userEvent.click(dialog.getByRole("button", { name: "Amount" }));
    fireEvent.change(dialog.getByLabelText("Amount minimum"), {
      target: { value: "40" },
    });
    fireEvent.change(dialog.getByLabelText("Amount maximum"), {
      target: { value: "42" },
    });
    await userEvent.click(dialog.getByRole("button", { name: "Apply" }));

    await expect(
      await canvas.findByRole("button", { name: "Remove Amount filter" }),
    ).toBeVisible();
    await expect(canvas.getByText("40–42")).toBeVisible();
  },
};

/** A date column narrows to a from/to window. */
export const DateRange: Story = {
  decorators: [
    withQueryData([ORDERS], FakeDuckDb.withRows(ALL)),
    withPageFilters(new FakeFilterUrlPort("")),
  ],
  play: async ({ canvas }) => {
    await userEvent.click(trigger(canvas));
    const dialog = await filterDialog();
    await userEvent.click(dialog.getByRole("button", { name: "Ordered" }));
    fireEvent.change(dialog.getByLabelText("Ordered from"), {
      target: { value: "2026-01-01" },
    });
    fireEvent.change(dialog.getByLabelText("Ordered to"), {
      target: { value: "2026-01-31" },
    });
    await userEvent.click(dialog.getByRole("button", { name: "Apply" }));

    await expect(
      await canvas.findByRole("button", { name: "Remove Ordered filter" }),
    ).toBeVisible();
  },
};

/** A URL-seeded state restores its chips on first paint. */
export const Restored: Story = {
  decorators: [
    withQueryData([ORDERS], FakeDuckDb.withRows(ALL)),
    withPageFilters(CITIES),
  ],
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("button", { name: "Remove Region filter" }),
    ).toBeVisible();
    await expect(
      canvas.getByRole("button", { name: "Remove Amount filter" }),
    ).toBeVisible();
    await expect(trigger(canvas)).toHaveAttribute(
      "aria-label",
      "Filter orders, 2 active",
    );
  },
};

/** A search that matches no value says so rather than showing an empty box. */
export const NoMatchingValues: Story = {
  decorators: [
    withQueryData([ORDERS], FakeDuckDb.withRows(ALL)),
    withPageFilters(new FakeFilterUrlPort("")),
  ],
  play: async ({ canvas }) => {
    await userEvent.click(trigger(canvas));
    const dialog = await filterDialog();
    await userEvent.click(dialog.getByRole("button", { name: "Region" }));
    await userEvent.type(
      dialog.getByRole("textbox", { name: "Search Region values" }),
      "zzz",
    );
    await expect(dialog.getByText("No matching values")).toBeVisible();
  },
};

/** One click drops every condition and the URL param with it. */
export const Cleared: Story = {
  decorators: [
    withQueryData([ORDERS], FakeDuckDb.withRows(ALL)),
    withPageFilters(
      new FakeFilterUrlPort(
        `?orders_filter=${encodeURIComponent(
          JSON.stringify({
            conditions: [{ column: "region", kind: "text", values: ["West"] }],
          }),
        )}`,
      ),
    ),
  ],
  play: async ({ canvas }) => {
    await canvas.findByRole("button", { name: "Remove Region filter" });
    await userEvent.click(canvas.getByRole("button", { name: "Clear all" }));
    await waitFor(() =>
      expect(
        canvas.queryByRole("button", { name: "Remove Region filter" }),
      ).toBeNull(),
    );
  },
};

/** An authored column the result cannot serve names the mistake in place. */
export const UnknownColumn: Story = {
  args: { columns: ["nope"] },
  decorators: [
    withQueryData([ORDERS], FakeDuckDb.withRows(ALL)),
    withPageFilters(new FakeFilterUrlPort("")),
  ],
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("alert")).toHaveTextContent("nope");
  },
};

/** The trigger waits for the fence's first result. */
export const Loading: Story = {
  decorators: pendingData([ORDERS]),
  play: async ({ canvas }) => {
    await expect(trigger(canvas)).toBeDisabled();
  },
};

/** A failed fence shows its own error where the trigger would sit. */
export const Failed: Story = {
  decorators: failingData(
    [ORDERS],
    "Catalog Error: Table orders does not exist",
  ),
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Catalog Error",
    );
  },
};
