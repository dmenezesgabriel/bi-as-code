import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Row } from "../data/types";
import { DataTable } from "../widgets/table/data-table";
import { TableControlProvider } from "./webmcp-table-tools";
import {
  FakeWebMcpContext,
  installWebMcpContext,
  toolNamed,
  uninstallWebMcpContext,
} from "./webmcp.fixture";

const ROWS: Row[] = Array.from({ length: 39 }, (_, index) => ({
  week: `w${index + 1}`,
  orders: 100 - index,
}));

const visibleWeeks = () =>
  screen
    .getAllByRole("row")
    .slice(1)
    .map((row) => (row as HTMLTableRowElement).cells[0]?.textContent);

const ordersHeader = () => screen.getByRole("columnheader", { name: "Orders" });

afterEach(uninstallWebMcpContext);

function renderTable() {
  return render(
    <TableControlProvider>
      <DataTable downloadName="orders" rows={ROWS} pageSize={10} />
    </TableControlProvider>,
  );
}

async function mountedTools(context: FakeWebMcpContext) {
  await waitFor(() => expect(context.registrations).toHaveLength(3));
  return context.registrations.map((entry) => entry.tool);
}

async function call(
  tools: Awaited<ReturnType<typeof mountedTools>>,
  name: string,
  input: Readonly<Record<string, unknown>>,
): Promise<unknown> {
  let result: unknown;
  await act(async () => {
    result = await toolNamed(tools, name).execute(input);
  });
  return result;
}

async function setupMountedTable() {
  const context = new FakeWebMcpContext();
  installWebMcpContext(context);
  renderTable();
  return { context, tools: await mountedTools(context) };
}

describe("TableControlProvider", () => {
  it("registers the three table tools and aborts them on unmount", async () => {
    // Arrange
    const context = new FakeWebMcpContext();
    installWebMcpContext(context);
    const view = renderTable();

    // Act
    const tools = await mountedTools(context);

    // Assert
    expect(tools.map((tool) => tool.name)).toEqual([
      "list_tables",
      "sort_table",
      "paginate_table",
    ]);
    const signals = context.registrations.map((entry) => entry.signal);
    view.unmount();
    expect(signals.every((signal) => signal?.aborted)).toBe(true);
  });

  it("still provides the registry, unwritten to, where WebMCP is absent", () => {
    // Arrange
    installWebMcpContext(undefined);
    const log = vi.spyOn(console, "error");

    // Act
    renderTable();

    // Assert
    expect(
      screen.getByRole("columnheader", { name: "Orders" }),
    ).toBeInTheDocument();
    expect(log).not.toHaveBeenCalled();
  });
});

describe("the table tools over a mounted DataTable", () => {
  it("lists the table with its visible columns and page count", async () => {
    // Arrange
    const { tools } = await setupMountedTable();

    // Act
    const listed = await call(tools, "list_tables", {});

    // Assert
    expect(listed).toEqual({
      tables: [
        {
          id: "orders",
          name: "orders",
          columns: [
            { id: "week", title: "Week" },
            { id: "orders", title: "Orders" },
          ],
          sort: null,
          page: 1,
          pageCount: 4,
          rowCount: 39,
        },
      ],
    });
  });

  it("sorts exactly as the header cycle does, and returns to page 1", async () => {
    // Arrange
    const { tools } = await setupMountedTable();

    // Act
    await call(tools, "sort_table", {
      table: "orders",
      column: "orders",
      direction: "asc",
    });

    // Assert
    expect(ordersHeader()).toHaveAttribute("aria-sort", "ascending");
    expect(visibleWeeks()[0]).toBe("w39");
    expect(screen.getByText("Page 1 of 4 · 39 rows")).toBeInTheDocument();

    await call(tools, "paginate_table", { table: "orders", page: 3 });
    expect(screen.getByText("Page 3 of 4 · 39 rows")).toBeInTheDocument();

    await call(tools, "sort_table", {
      table: "orders",
      column: "orders",
      direction: "desc",
    });
    expect(ordersHeader()).toHaveAttribute("aria-sort", "descending");
    expect(screen.getByText("Page 1 of 4 · 39 rows")).toBeInTheDocument();
    expect(visibleWeeks()[0]).toBe("w1");
  });

  it("clears the sort to the query order for direction none", async () => {
    // Arrange
    const { tools } = await setupMountedTable();
    await call(tools, "sort_table", {
      table: "orders",
      column: "orders",
      direction: "asc",
    });

    // Act
    const cleared = await call(tools, "sort_table", {
      table: "orders",
      column: "orders",
      direction: "none",
    });

    // Assert
    expect(ordersHeader()).toHaveAttribute("aria-sort", "none");
    expect(visibleWeeks()[0]).toBe("w1");
    expect(cleared).toMatchObject({ table: { sort: null, page: 1 } });
  });

  it("does not register an empty table", async () => {
    // Arrange
    const context = new FakeWebMcpContext();
    installWebMcpContext(context);
    render(
      <TableControlProvider>
        <DataTable downloadName="orders" rows={[]} pageSize={10} />
      </TableControlProvider>,
    );
    const tools = await mountedTools(context);

    // Act
    const listed = await call(tools, "list_tables", {});

    // Assert
    expect(listed).toEqual({ tables: [] });
  });
});

describe("useRegisterTableControl", () => {
  it("is inert where no provider is mounted", () => {
    // Arrange
    installWebMcpContext(undefined);
    const log = vi.spyOn(console, "error");

    // Act
    render(<DataTable downloadName="orders" rows={ROWS.slice(0, 3)} />);

    // Assert
    expect(
      screen.getByRole("columnheader", { name: "Orders" }),
    ).toBeInTheDocument();
    expect(log).not.toHaveBeenCalled();
  });
});
