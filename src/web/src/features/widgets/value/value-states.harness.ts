import { screen } from "@testing-library/react";
import { expect } from "vitest";
import { FakeDuckDb } from "../../data/fake-duckdb";

/** Mounts a value widget over the fake `DuckDb` it should read from. */
type ValueMount = (db: FakeDuckDb) => void;

/**
 * The two faces every `<Value>`-family widget shares through `ValueResult`:
 * the in-flight pulse and the en dash for a query with no rows. Asserted once
 * here so each widget's test keeps only its wiring.
 */

/** Asserts the in-flight pulse and no alert. */
export async function expectValuePending(mount: ValueMount): Promise<void> {
  mount(FakeDuckDb.pending());
  expect(await screen.findByRole("status")).toBeInTheDocument();
}

/** Asserts the en dash for empty rows and no alert. */
export async function expectValueEmpty(mount: ValueMount): Promise<void> {
  mount(FakeDuckDb.withRows([]));
  expect(await screen.findByText("–")).toBeInTheDocument();
  expect(screen.queryByRole("alert")).toBeNull();
}
