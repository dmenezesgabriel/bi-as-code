import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { clausePoint } from "./clause";
import type { QueryClient } from "./types";
import { Selection } from "./selection";

/**
 * The cross-filter's algebra is the whole page's behaviour: every clause
 * published anywhere filters every client that did not publish it, and a
 * client that did publish one still sees the others. So the predicate for a
 * client must depend on the set of clauses, not on the order they arrived in,
 * and a reset must leave nothing behind — neither a clause nor an `active`
 * marker that the next update would build on.
 */

/** Minimal `QueryClient`s: identity is what the selection keys on. */
const fakeClient = (): QueryClient => ({
  query: () => undefined,
  queryPending: () => {},
  queryResult: () => {},
  queryError: () => {},
});

const clientA = fakeClient();
const clientB = fakeClient();
const clientC = fakeClient();
const clients = [clientA, clientB, clientC];

interface Publication {
  readonly source: object;
  readonly column: string;
  readonly value: string;
  readonly skip: readonly QueryClient[];
}

const publication = fc.record({
  column: fc.constantFrom("region", "channel", "segment"),
  value: fc.constantFrom("West", "East", "Direct"),
  skip: fc.subarray([...clients], { maxLength: 2 }),
});

const publications = fc
  .array(publication, { minLength: 1, maxLength: 3 })
  .map((items) =>
    items.map((item, index) => ({
      ...item,
      // A unique value per publication so "this clause is hidden" is
      // observable in the predicate's params.
      value: `${item.value}-${index}`,
      source: { id: index },
    })),
  );

/** The predicate's conjuncts and params as order-independent collections. */
const conjuncts = (
  predicate: { sql: string; params: readonly unknown[] } | undefined,
) =>
  predicate === undefined
    ? undefined
    : {
        fragments: predicate.sql.replaceAll(/[()]/g, "").split(" AND ").sort(),
        params: [...predicate.params].sort(),
      };

const toClause = (item: Publication) =>
  clausePoint(item.column, item.value, {
    source: item.source,
    clients: new Set(item.skip),
  });

const publish = (selection: Selection, item: Publication) =>
  selection.update(toClause(item));

const publishAll = (selection: Selection, items: readonly Publication[]) => {
  for (const item of items) publish(selection, item);
  return selection;
};

describe("Selection.predicate invariants", () => {
  it("is the same predicate whatever order the clauses arrived in", () => {
    fc.assert(
      fc.property(publications, (items) => {
        const forward = publishAll(Selection.crossfilter(), items);
        fc.assert(
          fc.property(
            fc.shuffledSubarray(items, { minLength: items.length }),
            (shuffled) => {
              const reordered = publishAll(Selection.crossfilter(), shuffled);
              for (const client of clients) {
                // A conjunction's conjuncts are unordered, so the two
                // orders may spell the same predicate differently.
                expect(conjuncts(reordered.predicate(client))).toEqual(
                  conjuncts(forward.predicate(client)),
                );
              }
            },
          ),
          { numRuns: 10 },
        );
      }),
    );
  });

  it("keeps another source's clause when the active one skips the client", () => {
    const mine = { id: "mine" };
    const other = { id: "other" };
    const selection = Selection.crossfilter();
    // The other source publishes first, so the client's own clause is the
    // active one — the exact order that used to blank the whole predicate.
    selection.update(
      clausePoint("channel", "Direct", {
        source: other,
        clients: new Set([clientB]),
      }),
    );
    selection.update(
      clausePoint("region", "West", {
        source: mine,
        clients: new Set([clientA]),
      }),
    );

    expect(selection.active?.value).toBe("West");
    expect(selection.predicate(clientA)).toEqual({
      sql: '"channel" = ?',
      params: ["Direct"],
    });
  });

  it("still hides its own clause from the client that published it", () => {
    fc.assert(
      fc.property(publications, (items) => {
        const selection = publishAll(Selection.crossfilter(), items);
        for (const item of items) {
          for (const client of item.skip) {
            const predicate = selection.predicate(client);
            expect(predicate?.params ?? []).not.toContain(item.value);
          }
        }
      }),
    );
  });
});

describe("Selection.reset invariants", () => {
  it("leaves no clauses and no active clause", () => {
    fc.assert(
      fc.property(publications, (items) => {
        const selection = publishAll(Selection.crossfilter(), items);
        selection.reset();
        expect(selection.clauses).toEqual([]);
        expect(selection.active).toBeUndefined();
        for (const client of clients) {
          expect(selection.predicate(client)).toBeUndefined();
        }
      }),
    );
  });

  it("keeps reset and update consistent under a sequence", () => {
    fc.assert(
      fc.property(
        fc.array(fc.constantFrom("publish", "reset"), {
          minLength: 1,
          maxLength: 8,
        }),
        publications,
        (actions, items) => {
          const selection = Selection.crossfilter();
          let published = 0;
          for (const action of actions) {
            if (action === "publish") {
              publish(selection, items[published % items.length]!);
              published += 1;
            } else {
              selection.reset();
            }
          }
          if (selection.clauses.length === 0) {
            expect(selection.active).toBeUndefined();
          } else {
            expect(selection.clauses).toContain(selection.active);
          }
        },
      ),
    );
  });
});

describe("Selection.updateAll invariants", () => {
  it("resolves the same clauses and predicates as publishing one at a time", () => {
    fc.assert(
      fc.property(publications, (items) => {
        const batched = Selection.crossfilter().updateAll(items.map(toClause));
        const sequential = publishAll(Selection.crossfilter(), items);

        expect(batched.clauses).toEqual(sequential.clauses);
        for (const client of clients) {
          expect(conjuncts(batched.predicate(client))).toEqual(
            conjuncts(sequential.predicate(client)),
          );
        }
      }),
    );
  });

  it("delivers once however many clauses the publish carries", () => {
    fc.assert(
      fc.property(publications, (items) => {
        const selection = Selection.crossfilter();
        let deliveries = 0;
        selection.subscribe(() => {
          deliveries += 1;
        });

        selection.updateAll(items.map(toClause));

        expect(deliveries).toBe(1);
      }),
    );
  });
});

describe("Selection.single invariants", () => {
  it("never keeps two clauses", () => {
    fc.assert(
      fc.property(publications, (items) => {
        const selection = publishAll(Selection.single(), items);
        expect(selection.clauses.length).toBeLessThanOrEqual(1);
        if (selection.clauses.length === 1) {
          expect(selection.clauses[0]).toBe(selection.active);
        }
      }),
    );
  });
});
