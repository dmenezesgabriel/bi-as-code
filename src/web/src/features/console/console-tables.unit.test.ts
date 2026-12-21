import { describe, expect, it } from "vitest";
import type { ManifestPageEntry } from "@contract/manifest";
import { consoleTables } from "./console-tables";

function page(
  route: string,
  sqlTables?: Record<string, string>,
): ManifestPageEntry {
  return {
    route,
    file: `pages${route === "/" ? "/index" : route}.md`,
    isIndex: route === "/",
    sqlTables,
  };
}

describe("consoleTables", () => {
  it("keeps the project's own tables and adds every page's", () => {
    // Arrange
    const pages = [
      page("/", { orders: "data/orders.parquet" }),
      page("/map", { cities: "data/city-orders.csv" }),
    ];

    // Act
    const tables = consoleTables({ shared: "data/shared.parquet" }, pages);

    // Assert
    expect(tables).toEqual({
      shared: "data/shared.parquet",
      orders: "data/orders.parquet",
      cities: "data/city-orders.csv",
    });
  });

  it("collapses one name bound to one source on several pages", () => {
    // Arrange
    const pages = [
      page("/", { orders: "data/orders.parquet" }),
      page("/dashboard", { orders: "data/orders.parquet" }),
    ];

    // Act
    const tables = consoleTables({}, pages);

    // Assert
    expect(tables).toEqual({ orders: "data/orders.parquet" });
  });

  it("keeps the project's binding when a page rebinds the name", () => {
    // Arrange
    const pages = [page("/", { orders: "data/page-orders.csv" })];

    // Act
    const tables = consoleTables({ orders: "data/orders.parquet" }, pages);

    // Assert
    expect(tables).toEqual({ orders: "data/orders.parquet" });
  });

  it("keeps the first page's binding when two pages disagree", () => {
    // Arrange
    const pages = [
      page("/first", { orders: "data/first.csv" }),
      page("/second", { orders: "data/second.csv" }),
    ];

    // Act
    const tables = consoleTables({}, pages);

    // Assert
    expect(tables).toEqual({ orders: "data/first.csv" });
  });

  it("adds nothing for a page that declares no tables", () => {
    // Act
    const tables = consoleTables({}, [page("/plain")]);

    // Assert
    expect(tables).toEqual({});
  });
});
