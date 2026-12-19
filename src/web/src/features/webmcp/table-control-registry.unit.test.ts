import { describe, expect, it } from "vitest";
import {
  createTableControlRegistry,
  tableState,
} from "./table-control-registry";
import { FakeTableControl } from "./webmcp.fixture";

describe("createTableControlRegistry", () => {
  it("lists a mounted table under its fence name with its live readout", () => {
    // Arrange
    const registry = createTableControlRegistry();
    const table = new FakeTableControl("order_detail");

    // Act
    registry.register(table);

    // Assert
    expect(registry.list()).toEqual([tableState("order_detail", table.read())]);
    expect(registry.get("order_detail")).toBe(table);
  });

  it("suffixes the second table mounted under the same name", () => {
    // Arrange
    const registry = createTableControlRegistry();
    const first = new FakeTableControl("channel_mix");
    const second = new FakeTableControl("channel_mix");

    // Act
    registry.register(first);
    registry.register(second);

    // Assert
    expect(registry.list().map((table) => table.id)).toEqual([
      "channel_mix",
      "channel_mix#2",
    ]);
    expect(registry.get("channel_mix")).toBe(first);
    expect(registry.get("channel_mix#2")).toBe(second);
  });

  it("keeps the surviving id when the first duplicate unmounts", () => {
    // Arrange
    const registry = createTableControlRegistry();
    const first = new FakeTableControl("channel_mix");
    const second = new FakeTableControl("channel_mix");
    const disposeFirst = registry.register(first);
    registry.register(second);

    // Act
    disposeFirst();

    // Assert
    expect(registry.list().map((table) => table.id)).toEqual(["channel_mix#2"]);
    expect(registry.get("channel_mix")).toBeUndefined();
    expect(registry.get("channel_mix#2")).toBe(second);
  });

  it("drops a table on disposal and leaves an unknown id undefined", () => {
    // Arrange
    const registry = createTableControlRegistry();
    const dispose = registry.register(new FakeTableControl("orders"));

    // Act
    dispose();

    // Assert
    expect(registry.list()).toEqual([]);
    expect(registry.get("orders")).toBeUndefined();
  });

  it("reports the sort and page a handle applies", () => {
    // Arrange
    const registry = createTableControlRegistry();
    const table = new FakeTableControl("orders", {
      columns: [
        { id: "region", title: "Region" },
        { id: "amount", title: "Amount" },
      ],
      rowCount: 25,
      pageCount: 3,
    });
    registry.register(table);

    // Act
    const sorted = table.sort("amount", "asc");
    const paged = table.goToPage(2);

    // Assert
    expect(sorted).toMatchObject({
      sort: { column: "amount", direction: "asc" },
      page: 1,
    });
    expect(paged).toMatchObject({ page: 2, pageCount: 3, rowCount: 25 });
    expect(registry.list()[0]).toMatchObject({ id: "orders", page: 2 });
  });
});

describe("tableState", () => {
  it("pairs a readout with the id the registry assigned", () => {
    // Arrange
    const table = new FakeTableControl("orders");

    // Act
    const state = tableState("orders#2", table.read());

    // Assert
    expect(state).toEqual({ ...table.read(), id: "orders#2" });
  });
});
