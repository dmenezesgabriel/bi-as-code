import { describe, expect, it } from "vitest";
import {
  LIST_TABLES_TOOL,
  PAGINATE_TABLE_TOOL,
  SORT_TABLE_TOOL,
} from "@contract/page-controls";
import { createTableControlRegistry } from "./table-control-registry";
import { tableWebMcpTools } from "./table-webmcp-tools";
import { FakeTableControl, toolNamed } from "./webmcp.fixture";

const COLUMNS = [
  { id: "order_id", title: "Order ID" },
  { id: "amount", title: "Amount" },
];

function setup() {
  const registry = createTableControlRegistry();
  const table = new FakeTableControl("order_detail", {
    columns: COLUMNS,
    rowCount: 355,
    pageCount: 36,
  });
  registry.register(table);
  return { registry, table, tools: tableWebMcpTools(registry) };
}

describe("tableWebMcpTools", () => {
  it("serves the shared definitions biac dev does not advertise", () => {
    // Arrange
    const { tools } = setup();

    // Assert
    expect(tools.map((tool) => tool.name)).toEqual([
      "list_tables",
      "sort_table",
      "paginate_table",
    ]);
    expect(tools[0]).toMatchObject(LIST_TABLES_TOOL);
    expect(tools[1]).toMatchObject(SORT_TABLE_TOOL);
    expect(tools[2]).toMatchObject(PAGINATE_TABLE_TOOL);
  });

  it("lists every mounted table with the id the tools take", async () => {
    // Arrange
    const { registry, tools } = setup();

    // Act
    const result = await toolNamed(tools, "list_tables").execute({});

    // Assert
    expect(result).toEqual({ tables: registry.list() });
    expect(result).toMatchObject({
      tables: [
        {
          id: "order_detail",
          page: 1,
          pageCount: 36,
          rowCount: 355,
          sort: null,
          columns: COLUMNS,
        },
      ],
    });
  });

  it("sorts a table and answers with the state the reader will see", async () => {
    // Arrange
    const { table, tools } = setup();

    // Act
    const sorted = await toolNamed(tools, "sort_table").execute({
      table: "order_detail",
      column: "amount",
      direction: "asc",
    });

    // Assert
    expect(table.read()).toMatchObject({
      sort: { column: "amount", direction: "asc" },
      page: 1,
    });
    expect(sorted).toMatchObject({
      table: {
        id: "order_detail",
        sort: { column: "amount", direction: "asc" },
        page: 1,
      },
    });
  });

  it("clears the sort back to the query order for direction none", async () => {
    // Arrange
    const { table, tools } = setup();
    table.sort("amount", "desc");
    table.goToPage(4);

    // Act
    const cleared = await toolNamed(tools, "sort_table").execute({
      table: "order_detail",
      column: "amount",
      direction: "none",
    });

    // Assert
    expect(cleared).toMatchObject({ table: { sort: null, page: 1 } });
  });

  it("shows a 1-based page and answers with it", async () => {
    // Arrange
    const { table, tools } = setup();

    // Act
    const paged = await toolNamed(tools, "paginate_table").execute({
      table: "order_detail",
      page: 3,
    });

    // Assert
    expect(table.read().page).toBe(3);
    expect(paged).toMatchObject({
      table: { id: "order_detail", page: 3, pageCount: 36 },
    });
  });

  it("names the mounted tables when the id is unknown", async () => {
    // Arrange
    const { tools } = setup();

    // Act / Assert
    expect(() =>
      toolNamed(tools, "sort_table").execute({
        table: "orders",
        column: "amount",
        direction: "asc",
      }),
    ).toThrow(/Unknown table "orders".*list_tables.*"order_detail"/);
  });

  it("names the visible columns when the column is unknown", async () => {
    // Arrange
    const { tools } = setup();

    // Act / Assert
    expect(() =>
      toolNamed(tools, "sort_table").execute({
        table: "order_detail",
        column: "revenue",
        direction: "asc",
      }),
    ).toThrow(
      /Unknown column "revenue" for table "order_detail"; expected one of "order_id", "amount"/,
    );
  });

  it("names the page range when the page is past the last one", async () => {
    // Arrange
    const { tools } = setup();

    // Act / Assert
    expect(() =>
      toolNamed(tools, "paginate_table").execute({
        table: "order_detail",
        page: 99,
      }),
    ).toThrow(/Invalid page 99 for table "order_detail"; expected 1 to 36/);
  });

  it("addresses one of two mounts of the same fence by its suffixed id", async () => {
    // Arrange
    const registry = createTableControlRegistry();
    const first = new FakeTableControl("channel_mix");
    const second = new FakeTableControl("channel_mix");
    registry.register(first);
    registry.register(second);
    const tools = tableWebMcpTools(registry);

    // Act
    await toolNamed(tools, "sort_table").execute({
      table: "channel_mix#2",
      column: "amount",
      direction: "desc",
    });

    // Assert
    expect(second.read().sort).toEqual({
      column: "amount",
      direction: "desc",
    });
    expect(first.read().sort).toBeNull();
  });
});
