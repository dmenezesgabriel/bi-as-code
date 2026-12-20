import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { clausePoint } from "../crossfilter/clause";
import type { QueryClient } from "../crossfilter/types";
import {
  dimensionGridClauses,
  type DimensionGridValue,
} from "../widgets/inputs/dimension-grid-model";
import { FakeFilterUrlPort } from "./fake-url-port";
import { Filter, type FilterOptions } from "./filter";
import { Filters } from "./filters";

/**
 * A filter that narrows several columns is one value and several clauses:
 * each column's clause must replace itself rather than accumulate, a
 * column's own query must escape its own clause and only that one, and the
 * page bar must still see the filter as one filter. These hold for every
 * value a grid can hold, not for the examples the unit tests picked.
 */

/** The grid's own factory — the wiring its component passes. */
const GRID_OPTIONS: FilterOptions<DimensionGridValue> = {
  column: false,
  clauses: dimensionGridClauses,
};

/** A dimension name a URL cannot carry SQL through, as the codec's contract allows. */
const dimensionName = fc.stringMatching(/^[a-z]{1,8}$/);

/** A pick the model holds: never blank, so the value is one the codec would keep. */
const pick = fc.stringMatching(/^[a-z][a-z0-9]{0,7}$/);

const dimension = fc.record({
  name: dimensionName,
  picks: fc.uniqueArray(pick, { minLength: 1, maxLength: 4 }),
});

/** A grid value: unique dimensions, each holding at least one pick. */
const gridValue: fc.Arbitrary<DimensionGridValue> = fc
  .uniqueArray(dimension, { selector: (held) => held.name, maxLength: 4 })
  .map((held) =>
    Object.fromEntries(held.map(({ name, picks }) => [name, picks])),
  );

const gridFilter = () =>
  new Filter<DimensionGridValue>(
    "grid",
    GRID_OPTIONS,
    new FakeFilterUrlPort(""),
  );

/** An inert client whose identity is all a skip set needs. */
const fakeClient = (): QueryClient => ({
  query: () => undefined,
  queryPending: () => {},
  queryResult: () => {},
  queryError: () => {},
});

/** The columns the filter's published clauses narrow, in publication order. */
const publishedColumns = (filter: Filter<DimensionGridValue>) =>
  filter.selection.clauses.map((clause) => clause.fields[0]);

describe("multi-clause filter invariants", () => {
  it("publishes one clause per held dimension, each on its own source", () => {
    fc.assert(
      fc.property(gridValue, (value) => {
        const filter = gridFilter();

        filter.value = value;

        const clauses = filter.selection.clauses;
        expect(clauses).toHaveLength(Object.keys(value).length);
        expect([...publishedColumns(filter)].sort()).toEqual(
          Object.keys(value).sort(),
        );
        for (const clause of clauses) {
          expect(clause.predicate?.params).toEqual(value[clause.fields[0]!]);
        }
        expect(new Set(clauses.map((clause) => clause.source)).size).toBe(
          clauses.length,
        );
      }),
    );
  });

  it("is applied exactly while it publishes a clause", () => {
    fc.assert(
      fc.property(gridValue, (value) => {
        const filter = gridFilter();

        filter.value = value;

        expect(filter.isApplied).toBe(filter.selection.clauses.length > 0);
      }),
    );
  });

  it("delivers at most once per value write, however many columns it holds", () => {
    fc.assert(
      fc.property(gridValue, gridValue, (first, second) => {
        const filter = gridFilter();
        filter.value = first;
        let deliveries = 0;
        filter.selection.subscribe(() => {
          deliveries += 1;
        });

        filter.value = second;

        expect(deliveries).toBeLessThanOrEqual(1);
      }),
    );
  });

  it("publishes an equal value once", () => {
    fc.assert(
      fc.property(gridValue, (value) => {
        const filter = gridFilter();
        filter.value = value;
        let deliveries = 0;
        filter.selection.subscribe(() => {
          deliveries += 1;
        });

        filter.value = { ...value };

        expect(deliveries).toBe(0);
      }),
    );
  });

  it("skips a column's own client on that column's clause and no other", () => {
    fc.assert(
      fc.property(gridValue, (value) => {
        const [key, ...others] = Object.keys(value);
        if (key === undefined) return;
        const filter = gridFilter();
        const ownClient = fakeClient();
        filter.registerClient(ownClient, key);

        filter.value = value;

        const predicate = filter.selection.predicate(ownClient);
        expect(predicate?.sql ?? "").not.toContain(`"${key}"`);
        for (const other of others)
          expect(predicate?.sql ?? "").toContain(`"${other}"`);
      }),
    );
  });

  it("leaves a chart's clause in place and never names its own as one", () => {
    fc.assert(
      fc.property(gridValue, gridValue, (first, second) => {
        const filters = new Filters(new FakeFilterUrlPort(""));
        const filter = filters.ensure<DimensionGridValue>("grid", GRID_OPTIONS);
        const chart = {};
        filter.selection.update(
          clausePoint("segment", "SMB", { source: chart }),
        );

        filter.value = first;
        filter.value = second;

        expect(
          filter.selection.clauses.filter((clause) => clause.source === chart),
        ).toHaveLength(1);
        expect(filters.chartSelections.map((entry) => entry.text)).toEqual([
          "segment = SMB",
        ]);
      }),
    );
  });
});
