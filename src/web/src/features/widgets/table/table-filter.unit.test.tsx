import { fireEvent, screen, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { FakeDuckDb } from "../../data/fake-duckdb";
import type { Row } from "../../data/types";
import { FakeFilterUrlPort } from "../../filters/fake-url-port";
import { useFilteredQueryRows } from "../../filters/use-filtered-query-rows";
import type { SqlBlock } from "../../pages/types";
import { renderWithRegistry } from "../value/registry-harness";
import { saveCsv } from "./save-csv";
import { Table } from "./table";
import { TableFilter } from "./table-filter";
import type { TableFilterProps } from "./types";

vi.mock("./save-csv", () => ({ saveCsv: vi.fn() }));

const ORDERS: SqlBlock = { name: "orders", sql: "select * from orders" };

const ALL: Row[] = [
  { region: "West", amount: 42, ordered: new Date("2026-01-05"), active: true },
  {
    region: "North",
    amount: 40,
    ordered: new Date("2026-01-06"),
    active: false,
  },
  { region: "West", amount: 45, ordered: new Date("2026-01-07"), active: true },
];

/** A `filters=["orders_filter"]` consumer — proves the clause reaches the query. */
function Consumer(): ReactElement | null {
  useFilteredQueryRows("orders", "orders_filter");
  return null;
}

const FILTERED = "select * from (select * from orders) where";

interface MountOptions {
  readonly props?: Partial<TableFilterProps>;
  readonly port?: FakeFilterUrlPort;
  readonly rows?: readonly Row[];
  readonly provider?: boolean;
}

/** Renders the filter beside a consumer of its clause, inside the page's providers. */
function renderFilter({
  props = {},
  port = new FakeFilterUrlPort(""),
  rows = ALL,
  provider = true,
}: MountOptions = {}): { db: FakeDuckDb; port: FakeFilterUrlPort } {
  const db = FakeDuckDb.withRows([...rows]);
  renderWithRegistry(
    <>
      <TableFilter
        id="orders_filter"
        data="orders"
        title="Filter orders"
        {...props}
      />
      <Consumer />
    </>,
    { db, blocks: [ORDERS], port: provider ? port : undefined },
  );
  return { db, port };
}

const trigger = () => screen.getByRole("button", { name: /^Filter orders/ });

async function enabledTrigger(): Promise<HTMLElement> {
  await waitFor(() => expect(trigger()).toBeEnabled());
  return trigger();
}

async function openColumns(): Promise<void> {
  fireEvent.click(await enabledTrigger());
  await screen.findByText("Filter by column");
}

async function pickColumn(name: string): Promise<void> {
  await openColumns();
  fireEvent.click(screen.getByRole("button", { name }));
}

function apply(): void {
  fireEvent.click(screen.getByRole("button", { name: "Apply" }));
}

describe("TableFilter — the fences it reads", () => {
  it("enables the trigger once the named fence's result lands", async () => {
    renderFilter();
    await enabledTrigger();
    expect(trigger()).toHaveAttribute("aria-expanded", "false");
  });

  it("degrades to a disabled trigger without a FiltersProvider", () => {
    renderFilter({ provider: false });
    expect(trigger()).toBeDisabled();
  });

  it("renders an inline alert for a data name no fence declares", async () => {
    renderFilter({ props: { data: "nope" } });

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("nope");
    expect(alert).toHaveTextContent("no sql fence");
  });

  it("renders the fence's query error instead of a trigger", async () => {
    renderWithRegistry(<TableFilter id="orders_filter" data="orders" />, {
      db: FakeDuckDb.failing("Catalog Error: Table orders does not exist"),
      blocks: [ORDERS],
      port: new FakeFilterUrlPort(""),
    });

    expect(await screen.findByRole("alert")).toHaveTextContent("Catalog Error");
  });

  it("offers nothing to filter when the result has no rows", async () => {
    renderFilter({ rows: [] });

    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: "Filter orders" }),
      ).toBeNull(),
    );
  });
});

describe("TableFilter — choosing a column", () => {
  it("lists text, number and date columns and skips booleans", async () => {
    renderFilter();
    await openColumns();

    expect(screen.getByRole("button", { name: "Region" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Amount" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Ordered" })).toBeDefined();
    expect(screen.queryByRole("button", { name: /^Active/ })).toBeNull();
  });

  it("limits the list to the authored columns", async () => {
    renderFilter({ props: { columns: ["region"] } });
    await openColumns();

    expect(screen.getByRole("button", { name: "Region" })).toBeDefined();
    expect(screen.queryByRole("button", { name: /^Amount/ })).toBeNull();
  });

  it("names an authored column the result cannot filter", async () => {
    renderFilter({ props: { columns: ["nope"] } });

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(`column "nope" cannot be filtered`);
    expect(alert).toHaveTextContent("region");
  });
});

describe("TableFilter — text values", () => {
  it("narrows the consumer to the chosen values and shows a chip", async () => {
    const { db, port } = renderFilter();

    await pickColumn("Region");
    fireEvent.click(screen.getByRole("button", { name: /^West/ }));
    fireEvent.click(screen.getByRole("button", { name: /^North/ }));
    apply();

    await waitFor(() =>
      expect(db.queries).toContainEqual({
        sql: `${FILTERED} "region" IN (?, ?)`,
        params: ["West", "North"],
      }),
    );
    expect(
      screen.getByRole("button", { name: "Remove Region filter" }),
    ).toBeDefined();
    expect(trigger()).toHaveAttribute("aria-label", "Filter orders, 1 active");
    const held = port.written.at(-1)?.searchParams.get("orders_filter");
    expect(held && JSON.parse(held)).toEqual({
      conditions: [
        { column: "region", kind: "text", values: ["West", "North"] },
      ],
    });
  });

  it("counts each value and shows the count beside it", async () => {
    renderFilter();
    await pickColumn("Region");

    expect(screen.getByRole("button", { name: /^West/ })).toHaveTextContent(
      "2",
    );
    expect(screen.getByRole("button", { name: /^North/ })).toHaveTextContent(
      "1",
    );
  });

  it("filters the value list by its search box", async () => {
    renderFilter();
    await pickColumn("Region");

    fireEvent.change(
      screen.getByRole("textbox", { name: "Search Region values" }),
      {
        target: { value: "nor" },
      },
    );

    expect(screen.queryByRole("button", { name: /^West/ })).toBeNull();
    expect(screen.getByRole("button", { name: /^North/ })).toBeDefined();
  });

  it("removes a chip and clears its URL param", async () => {
    const { port } = renderFilter();
    await pickColumn("Region");
    fireEvent.click(screen.getByRole("button", { name: /^West/ }));
    apply();
    await screen.findByRole("button", { name: "Remove Region filter" });

    fireEvent.click(
      screen.getByRole("button", { name: "Remove Region filter" }),
    );

    expect(
      screen.queryByRole("button", { name: "Remove Region filter" }),
    ).toBeNull();
    await waitFor(() =>
      expect(port.written.at(-1)?.searchParams.has("orders_filter")).toBe(
        false,
      ),
    );
    expect(trigger()).toHaveAttribute("aria-label", "Filter orders");
  });

  it("clears every condition in one click", async () => {
    const { port } = renderFilter();
    await pickColumn("Region");
    fireEvent.click(screen.getByRole("button", { name: /^West/ }));
    apply();
    await pickColumn("Amount");
    fireEvent.change(screen.getByLabelText("Amount minimum"), {
      target: { value: "40" },
    });
    apply();
    await screen.findByRole("button", { name: "Remove Amount filter" });

    fireEvent.click(screen.getByRole("button", { name: "Clear all" }));

    expect(
      screen.queryByRole("button", { name: "Remove Region filter" }),
    ).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Remove Amount filter" }),
    ).toBeNull();
    await waitFor(() =>
      expect(port.written.at(-1)?.searchParams.has("orders_filter")).toBe(
        false,
      ),
    );
  });
});

describe("TableFilter — number and date ranges", () => {
  it("binds a number range as BETWEEN", async () => {
    const { db } = renderFilter();
    await pickColumn("Amount");

    fireEvent.change(screen.getByLabelText("Amount minimum"), {
      target: { value: "40" },
    });
    fireEvent.change(screen.getByLabelText("Amount maximum"), {
      target: { value: "45" },
    });
    apply();

    await waitFor(() =>
      expect(db.queries).toContainEqual({
        sql: `${FILTERED} "amount" BETWEEN ? AND ?`,
        params: [40, 45],
      }),
    );
    expect(
      screen.getByRole("button", { name: "Remove Amount filter" }),
    ).toBeDefined();
  });

  it("binds a half-open number range as one comparison", async () => {
    const { db } = renderFilter();
    await pickColumn("Amount");

    fireEvent.change(screen.getByLabelText("Amount minimum"), {
      target: { value: "40" },
    });
    apply();

    await waitFor(() =>
      expect(db.queries).toContainEqual({
        sql: `${FILTERED} "amount" >= ?`,
        params: [40],
      }),
    );
  });

  it("refuses to apply a reversed range", async () => {
    renderFilter();
    await pickColumn("Amount");

    fireEvent.change(screen.getByLabelText("Amount minimum"), {
      target: { value: "45" },
    });
    fireEvent.change(screen.getByLabelText("Amount maximum"), {
      target: { value: "40" },
    });

    expect(screen.getByRole("button", { name: "Apply" })).toBeDisabled();
  });

  it("binds a date range as BETWEEN", async () => {
    const { db } = renderFilter();
    await pickColumn("Ordered");

    fireEvent.change(screen.getByLabelText("Ordered from"), {
      target: { value: "2026-01-01" },
    });
    fireEvent.change(screen.getByLabelText("Ordered to"), {
      target: { value: "2026-01-31" },
    });
    apply();

    await waitFor(() =>
      expect(db.queries).toContainEqual({
        sql: `${FILTERED} "ordered" BETWEEN ? AND ?`,
        params: ["2026-01-01", "2026-01-31"],
      }),
    );
  });
});

describe("TableFilter — URL state", () => {
  it("restores a held state's chip and re-queries on first paint", async () => {
    const state = {
      conditions: [{ column: "region", kind: "text", values: ["North"] }],
    };
    const port = new FakeFilterUrlPort(
      `?orders_filter=${encodeURIComponent(JSON.stringify(state))}`,
    );

    const { db } = renderFilter({ port });

    await screen.findByRole("button", { name: "Remove Region filter" });
    await waitFor(() =>
      expect(db.queries).toContainEqual({
        sql: `${FILTERED} "region" IN (?)`,
        params: ["North"],
      }),
    );
  });

  it("drops a stale condition from the URL once the result's columns are known", async () => {
    const stale = {
      conditions: [
        { column: "gone", kind: "text", values: ["x"] },
        { column: "region", kind: "text", values: ["West"] },
      ],
    };
    const port = new FakeFilterUrlPort(
      `?orders_filter=${encodeURIComponent(JSON.stringify(stale))}`,
    );

    renderFilter({ port });

    await screen.findByRole("button", { name: "Remove Region filter" });
    await waitFor(() => {
      const raw = port.written.at(-1)?.searchParams.get("orders_filter");
      expect(raw && JSON.parse(raw)).toEqual({
        conditions: [{ column: "region", kind: "text", values: ["West"] }],
      });
    });
  });
});

/** The popover's column button — the table's sort header shares its name. */
function popoverColumn(name: string): HTMLElement {
  const found = [
    ...document.body.querySelectorAll<HTMLButtonElement>("button[aria-label]"),
  ].find((button) => button.getAttribute("aria-label") === name);
  if (!found) throw new Error(`no popover column "${name}"`);
  return found;
}

describe("TableFilter — with its table", () => {
  const WEST = ALL.filter((row) => row.region === "West");

  /** The filter beside a `<Table>` that declares its id, fed by a filtered result. */
  function renderWithTable(): void {
    const db = FakeDuckDb.withRowsWhen([...ALL], (sql) =>
      sql.includes('"region" IN (?)') ? WEST : null,
    );
    renderWithRegistry(
      <>
        <TableFilter id="orders_filter" data="orders" title="Filter orders" />
        <Table data="orders" filters="orders_filter" />
      </>,
      { db, blocks: [ORDERS], port: new FakeFilterUrlPort("") },
    );
  }

  it("narrows the table and the download to the filtered rows", async () => {
    vi.mocked(saveCsv).mockClear();
    renderWithTable();
    await waitFor(() => expect(screen.getAllByRole("row")).toHaveLength(4));

    fireEvent.click(
      await screen.findByRole("button", { name: "Filter orders" }),
    );
    fireEvent.click(popoverColumn("Region"));
    fireEvent.click(await screen.findByRole("button", { name: /^West/ }));
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));

    await waitFor(() => expect(screen.getAllByRole("row")).toHaveLength(3));

    fireEvent.click(screen.getByRole("button", { name: "Download CSV" }));
    const call = vi.mocked(saveCsv).mock.calls.at(-1);
    expect(call?.[0]).toBe("orders.csv");
    const lines = String(call?.[1]).split("\r\n");
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain("Region");
    expect(lines.slice(1).every((line) => line.includes("West"))).toBe(true);
  });
});
