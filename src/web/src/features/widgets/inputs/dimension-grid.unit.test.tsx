import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { FakeDuckDb } from "../../data/fake-duckdb";
import type { Row } from "../../data/types";
import { FakeFilterUrlPort } from "../../filters/fake-url-port";
import type { SqlBlock } from "../../pages/types";
import { renderWithRegistry } from "../value/registry-harness";
import { DimensionGrid } from "./dimension-grid";
import type { DimensionGridProps } from "./types";

const BLOCK: SqlBlock = {
  name: "orders",
  sql: "select region, channel, amount from orders",
};

/** The fence's own rows — what dimension auto-detection reads. */
const BASE_ROWS: Row[] = [
  { region: "West", channel: "Direct", amount: 10, territory: "West" },
  { region: "North", channel: "Direct", amount: 5, territory: "East" },
  { region: "South", channel: "Organic", amount: 2, territory: "East" },
];

const REGION_COLUMN: Row[] = [
  { dimension_value: "West", metric_value: 40 },
  { dimension_value: "North", metric_value: 10 },
];

const CHANNEL_COLUMN: Row[] = [
  { dimension_value: "Direct", metric_value: 32 },
  { dimension_value: "Organic", metric_value: 8 },
];

/** The fence's rows for the page's own query, each column's rows for its aggregate. */
function gridDb(rows: Row[] = BASE_ROWS): FakeDuckDb {
  return FakeDuckDb.withRowsWhen(rows, (sql) => {
    if (sql.includes('"region" as dimension_value')) return REGION_COLUMN;
    if (sql.includes('"channel" as dimension_value')) return CHANNEL_COLUMN;
    return null;
  });
}

/** Mounts `<DimensionGrid>` as a compiled page does — registry, runtime, filters. */
function renderGrid(
  props: Partial<DimensionGridProps> = {},
  { db, port }: { db?: FakeDuckDb; port?: FakeFilterUrlPort } = {},
): FakeDuckDb {
  const mounted = db ?? gridDb();
  renderWithRegistry(<DimensionGrid id="grid" data="orders" {...props} />, {
    db: mounted,
    blocks: [BLOCK],
    port: port ?? new FakeFilterUrlPort(""),
  });
  return mounted;
}

/** One value's button in a column named `column`, once its rows have landed. */
async function valueButton(
  column: string,
  value: string,
): Promise<HTMLElement> {
  const group = await screen.findByRole("group", { name: column });
  return waitFor(() => {
    const button = [...group.querySelectorAll("button")].find((element) =>
      element.textContent?.startsWith(value),
    );
    if (!button) throw new Error(`no "${value}" in the ${column} column`);
    return button;
  });
}

/** The `grid` param of the port's last write, `null` when the write deleted it. */
function lastParam(port: FakeFilterUrlPort): string | null {
  return port.written.at(-1)?.searchParams.get("grid") ?? null;
}

describe("DimensionGrid — columns", () => {
  it("shows one column per detected dimension, titled by the column", async () => {
    renderGrid();

    expect(
      await screen.findByRole("group", { name: "Region" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Channel" })).toBeInTheDocument();
    expect(await valueButton("Region", "West")).toBeInTheDocument();
    expect(await valueButton("Channel", "Direct")).toBeInTheDocument();
  });

  it("scales each bar to its own column's top value", async () => {
    renderGrid();

    const top = await valueButton("Region", "West");
    const second = await valueButton("Region", "North");

    expect(barOf(top).style.width).toBe("100%");
    expect(barOf(second).style.width).toBe("25%");
  });

  it("formats every measure with `fmt`", async () => {
    renderGrid({ fmt: "usd" });

    expect((await valueButton("Region", "West")).textContent).toContain("$40");
  });

  it("prints the default measure whole, as the table's numeric cells do", async () => {
    renderGrid();

    // The default measure is `count(*)`: a count reads 40, never 40.00.
    expect((await valueButton("Region", "West")).textContent).toBe("West40");
  });

  it("heads the grid with the authored title and subtitle", async () => {
    renderGrid({ title: "Orders", subtitle: "By dimension" });

    expect(await screen.findByText("Orders")).toBeInTheDocument();
    expect(screen.getByText("By dimension")).toBeInTheDocument();
  });

  it("aggregates with the authored metric over the top `limit` values", async () => {
    const db = renderGrid({ metric: "sum(amount)", limit: 3 });

    await valueButton("Region", "West");

    const sql = columnSql(db, "region");
    expect(sql).toContain("sum(amount) as metric_value");
    expect(sql).toContain("where rn <= 3");
  });
});

describe("DimensionGrid — picks", () => {
  it("writes one JSON param and marks the pick selected", async () => {
    const port = new FakeFilterUrlPort("");
    renderGrid({}, { port });

    const west = await valueButton("Region", "West");
    fireEvent.click(west);

    await waitFor(() => expect(lastParam(port)).toBe('{"region":["West"]}'));
    expect(await valueButton("Region", "West")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("re-queries the other column under the pick, and never the picked one under it", async () => {
    const db = renderGrid();

    fireEvent.click(await valueButton("Region", "West"));

    await waitFor(() => {
      const channel = columnSql(db, "channel");
      expect(channel).toContain('("region" IN (?))');
    });
    expect(db.queries).toContainEqual({
      sql: expect.stringContaining('"channel" as dimension_value'),
      params: expect.arrayContaining(["West"]),
    });
    expect(columnSql(db, "region")).not.toContain('("region" IN (?))');
  });

  it("restores the picks a URL carries", async () => {
    renderGrid(
      {},
      { port: new FakeFilterUrlPort('?grid={"region":["West"]}') },
    );

    expect(await valueButton("Region", "West")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("drops a URL key the detected dimensions do not hold", async () => {
    const port = new FakeFilterUrlPort(
      '?grid={"region":["West"],"secret":["x"]}',
    );
    renderGrid({}, { port });

    await waitFor(() => expect(lastParam(port)).toBe('{"region":["West"]}'));
  });

  it("adds and removes picks while `multiple` allows it", async () => {
    const port = new FakeFilterUrlPort("");
    renderGrid({}, { port });

    fireEvent.click(await valueButton("Region", "West"));
    fireEvent.click(await valueButton("Region", "North"));
    await waitFor(() =>
      expect(lastParam(port)).toBe('{"region":["West","North"]}'),
    );

    fireEvent.click(await valueButton("Region", "West"));
    await waitFor(() => expect(lastParam(port)).toBe('{"region":["North"]}'));
  });

  it("replaces the pick in a single-pick grid", async () => {
    const port = new FakeFilterUrlPort("");
    renderGrid({ multiple: false }, { port });

    fireEvent.click(await valueButton("Region", "West"));
    fireEvent.click(await valueButton("Region", "North"));

    await waitFor(() => expect(lastParam(port)).toBe('{"region":["North"]}'));
  });

  it("clears one column's picks, deleting the param when nothing is left", async () => {
    const port = new FakeFilterUrlPort("");
    renderGrid({}, { port });

    fireEvent.click(await valueButton("Region", "West"));
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Clear Region" }),
      ).toBeVisible(),
    );

    fireEvent.click(screen.getByRole("button", { name: "Clear Region" }));

    await waitFor(() => expect(lastParam(port)).toBeNull());
    expect(await valueButton("Region", "West")).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });
});

describe("DimensionGrid — cascade", () => {
  it("narrows the columns by the filters it lists", async () => {
    const db = renderGrid(
      { dimensions: ["region", "channel"], filters: ["territory"] },
      { port: new FakeFilterUrlPort("?territory=East") },
    );

    await valueButton("Region", "West");

    expect(db.queries).toContainEqual({
      sql: expect.stringContaining('"region" as dimension_value'),
      params: expect.arrayContaining(["East"]),
    });
  });
});

describe("DimensionGrid — faces", () => {
  it("marks its root so a sweep can count the grids a page draws", async () => {
    renderGrid();

    await valueButton("Region", "West");

    expect(document.querySelectorAll("[data-dimension-grid]")).toHaveLength(1);
  });

  it("says so when the fence's rows offer no dimension", async () => {
    renderGrid({}, { db: gridDb([{ amount: 1 }]) });

    expect(await screen.findByText(/No dimensions detected/)).toBeVisible();
  });

  it("names a fence the page does not declare", async () => {
    renderGrid({ data: "missing" });

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("missing");
    expect(alert).toHaveTextContent("no sql fence");
  });

  it("names the fence's own failure", async () => {
    renderGrid({}, { db: FakeDuckDb.failing("boom") });

    expect(await screen.findByRole("alert")).toHaveTextContent("boom");
  });

  it("renders a column whose query failed inside that column", async () => {
    const db = gridDb();
    db.failWhen = (sql) =>
      sql.includes('"channel" as dimension_value') ? "channel broke" : null;
    renderGrid({}, { db });

    const channel = await screen.findByRole("group", { name: "Channel" });
    expect(
      await within(channel).findByText(/channel broke/),
    ).toBeInTheDocument();
    expect(
      within(await screen.findByRole("group", { name: "Region" })).queryByRole(
        "alert",
      ),
    ).toBeNull();
  });

  it("shows the loading face while the fence is in flight", async () => {
    renderGrid({}, { db: FakeDuckDb.pending() });

    expect(await screen.findByRole("status")).toBeInTheDocument();
  });
});

/** The bar element a value draws behind its text. */
function barOf(button: HTMLElement): HTMLElement {
  const bar = button.querySelector<HTMLElement>("[data-bar]");
  if (!bar) throw new Error(`no bar inside "${button.textContent}"`);
  return bar;
}

/** The last SQL one column asked for. */
function columnSql(db: FakeDuckDb, dimension: string): string {
  const query = db.queries
    .filter((entry) => entry.sql.includes(`"${dimension}" as dimension_value`))
    .at(-1);
  if (!query) throw new Error(`the ${dimension} column never queried`);
  return query.sql;
}
