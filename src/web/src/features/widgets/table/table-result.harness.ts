import { screen } from "@testing-library/react";
import { expect } from "vitest";
import { FakeDuckDb } from "../../data/fake-duckdb";
import type { Row } from "../../data/types";

/** Mounts a result that reads its rows from the fake `DuckDb` it is given. */
type TableMount = (db: FakeDuckDb) => void;

/**
 * The faces a table result renders — the `<Table>` widget and the named
 * ` ```sql ` fence share one presentational core, so the rows and the three
 * non-success states are asserted once here and each call site keeps its
 * wiring.
 */

/** Asserts the shared core rendered the `orders` rows: headers, then values. */
export async function expectOrdersRows(): Promise<void> {
  expect(await screen.findByRole("table")).toBeInTheDocument();
  expect(
    screen.getAllByRole("columnheader").map((header) => header.textContent),
  ).toEqual(["Region", "Orders"]);
  expect(screen.getByRole("cell", { name: "West" })).toBeInTheDocument();
}

/** Asserts the in-flight pulse and that no table has rendered yet. */
export async function expectPendingTable(mount: TableMount): Promise<void> {
  const db = new FakeDuckDb();
  db.queryRows = () => new Promise<Row[]>(() => {});
  mount(db);
  expect(await screen.findByRole("status")).toBeInTheDocument();
  expect(screen.queryByRole("table")).toBeNull();
}

/** Asserts the inline alert names `orders` and the engine's message. */
export async function expectFailedTable(mount: TableMount): Promise<void> {
  const db = new FakeDuckDb();
  db.failWhen = () => "Catalog Error: Table orders does not exist";
  mount(db);
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("orders");
  expect(alert).toHaveTextContent("Table orders does not exist");
  expect(screen.queryByRole("table")).toBeNull();
}

/** Asserts the empty face — the row count, not an empty table. */
export async function expectEmptyTable(mount: TableMount): Promise<void> {
  const db = new FakeDuckDb();
  db.rows = [];
  mount(db);
  expect(await screen.findByText("0 rows")).toBeInTheDocument();
  expect(screen.queryByRole("table")).toBeNull();
}
