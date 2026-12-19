import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { FakeFilterUrlPort } from "./fake-url-port";
import { Filters } from "./filters";

/** The value shapes a duckdb-wasm result and the inputs hand a filter. */
const seedValue = fc.oneof(
  fc.string(),
  fc.integer(),
  fc.boolean(),
  fc.constant(null),
  fc.array(fc.string(), { maxLength: 4 }),
);

/** Ids the seeds shadow — prefixed so a page param or an unseeded id never collides. */
const seedId = fc.stringMatching(/^s_[a-z]{1,6}$/);
const unseededId = fc.stringMatching(/^u_[a-z]{1,6}$/);

describe("filter scope invariants", () => {
  it("never writes the URL for any seed value, now or after a set", () => {
    fc.assert(
      fc.property(seedId, seedValue, seedValue, (id, seed, next) => {
        const port = new FakeFilterUrlPort("?page=kept");
        const scope = new Filters(port).scoped({
          [id]: { column: "column", initialValue: seed },
        });

        expect(scope.ensure(id).value).toEqual(seed);
        scope.ensure(id).value = next;

        expect(port.written).toEqual([]);
      }),
    );
  });

  it("takes the seed even when the page URL holds that id", () => {
    fc.assert(
      fc.property(fc.string({ minLength: 1 }), seedValue, (pageValue, seed) => {
        const port = new FakeFilterUrlPort(
          `?region=${encodeURIComponent(pageValue)}`,
        );
        const filters = new Filters(port);
        filters.ensure("region");

        const scope = filters.scoped({
          region: { column: "region", initialValue: seed },
        });

        expect(scope.ensure("region").value).toEqual(seed);
      }),
    );
  });

  it("resolves the nearest seed when scopes nest", () => {
    fc.assert(
      fc.property(seedValue, seedValue, (outer, inner) => {
        const page = new Filters(new FakeFilterUrlPort(""));
        const outerScope = page.scoped({
          s_region: { column: "region", initialValue: outer },
        });
        const innerScope = outerScope.scoped({
          s_region: { column: "region", initialValue: inner },
        });

        expect(innerScope.ensure("s_region").value).toEqual(inner);
        expect(outerScope.ensure("s_region").value).toEqual(outer);
      }),
    );
  });

  it("lists each id once and resolves every listed filter through get", () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(seedId, { minLength: 0, maxLength: 4 }),
        fc.array(fc.stringMatching(/^p_[a-z]{1,6}$/), { maxLength: 4 }),
        (seedIds, pageIds) => {
          const page = new Filters(new FakeFilterUrlPort(""));
          for (const id of pageIds) page.ensure(id);
          const seeds: Record<
            string,
            { column: string; initialValue: string }
          > = {};
          for (const id of seedIds)
            seeds[id] = { column: id, initialValue: "s" };
          const scope = page.scoped(seeds);

          const listed = scope.list();
          const ids = listed.map((filter) => filter.id);

          expect(new Set(ids).size).toBe(ids.length);
          for (const filter of listed)
            expect(scope.get(filter.id)).toBe(filter);
          const expected = new Set([...pageIds, ...seedIds]);
          expect(new Set(ids)).toEqual(expected);
        },
      ),
    );
  });

  it("resolves an unseeded id to the page's own objects from any depth", () => {
    fc.assert(
      fc.property(
        unseededId,
        seedValue,
        fc.integer({ min: 1, max: 4 }),
        (id, seed, depth) => {
          const page = new Filters(new FakeFilterUrlPort(""));
          const filter = page.ensure(id);
          const selection = page.selection(id);
          let scope = page;
          for (let level = 0; level < depth; level += 1) {
            scope = scope.scoped({
              s_region: { column: "region", initialValue: seed },
            });
          }

          expect(scope.ensure(id)).toBe(filter);
          expect(scope.selection(id)).toBe(selection);
        },
      ),
    );
  });

  it("carries every page param its seeds do not shadow", () => {
    fc.assert(
      fc.property(seedId, seedValue, (id, seed) => {
        const page = new Filters(new FakeFilterUrlPort("?page=kept"));
        page.ensure("page");
        const scope = page.scoped({
          [id]: { column: "column", initialValue: seed },
        });

        const params = scope.heldParams();

        expect(params.page).toBe("kept");
        for (const key of Object.keys(params)) {
          expect(["page", id]).toContain(key);
        }
      }),
    );
  });
});
