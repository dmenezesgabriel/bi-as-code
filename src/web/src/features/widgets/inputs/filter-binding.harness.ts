import { waitFor } from "@testing-library/react";
import { expect } from "vitest";
import type { FakeDuckDb } from "../../data/fake-duckdb";

/**
 * Asserts that a `filters`-consumer never receives the widget's own predicate:
 * the consumer's query runs, then no query mentions the widget's column as a
 * filter — the contract every input shares when it is a consumer of another
 * filter rather than a predicate publisher.
 *
 * @example
 * await expectNoOwnPredicate(
 *   () => renderToggle({}, { consumer: true, port, blocks: [ORDERS] }),
 *   "large_orders",
 * );
 */
export async function expectNoOwnPredicate(
  mount: () => FakeDuckDb,
  column: string,
): Promise<void> {
  const db = mount();
  await waitFor(() => expect(db.queries.length).toBeGreaterThan(0));
  // A second turn lets a wrongly-published predicate issue its query too.
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(
    db.queries.filter(({ sql }) => sql.includes(`where ${column}`)),
  ).toHaveLength(0);
}
