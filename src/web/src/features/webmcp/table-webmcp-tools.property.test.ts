import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { createTableControlRegistry } from "./table-control-registry";
import { tableWebMcpTools } from "./table-webmcp-tools";
import { FakeTableControl } from "./webmcp.fixture";

const columnId = fc.constantFrom("order_id", "region", "amount");
const direction = fc.constantFrom("asc", "desc", "none");

/** A mounted table over arbitrary visible columns and page range. */
const mounted = fc
  .record({
    columns: fc.uniqueArray(columnId, { minLength: 1, maxLength: 3 }),
    pageCount: fc.integer({ min: 1, max: 500 }),
    rowCount: fc.integer({ min: 1, max: 100_000 }),
  })
  .map(({ columns, pageCount, rowCount }) => {
    const registry = createTableControlRegistry();
    registry.register(
      new FakeTableControl("orders", {
        columns: columns.map((id) => ({ id, title: id })),
        pageCount,
        rowCount,
      }),
    );
    return { registry, tools: tableWebMcpTools(registry) };
  });

describe("table tools — properties", () => {
  it("sorts exactly the listed columns, for every direction, back at page 1", () => {
    fc.assert(
      fc.property(mounted, direction, (state, value) => {
        const column = state.registry.list()[0]?.columns[0]?.id;
        if (column === undefined) return;

        const result = state.tools[1]?.execute({
          table: "orders",
          column,
          direction: value,
        });

        expect(result).toMatchObject({
          table: {
            id: "orders",
            sort: value === "none" ? null : { column, direction: value },
            page: 1,
          },
        });
      }),
    );
  });

  it("refuses a column the table does not show, naming it", () => {
    fc.assert(
      fc.property(
        mounted,
        fc
          .stringMatching(/^[a-z_]{1,10}$/)
          .filter((name) => !["order_id", "region", "amount"].includes(name)),
        (state, column) => {
          expect(() =>
            state.tools[1]?.execute({
              table: "orders",
              column,
              direction: "asc",
            }),
          ).toThrow(/Unknown column/);
        },
      ),
    );
  });

  it("paginates exactly 1..pageCount and refuses every page above it", () => {
    fc.assert(
      fc.property(
        mounted,
        fc.integer({ min: 1, max: 100_000 }),
        (state, page) => {
          const listed = state.registry.list()[0];
          if (listed === undefined) return;

          if (page > listed.pageCount) {
            expect(() =>
              state.tools[2]?.execute({ table: "orders", page }),
            ).toThrow(/Invalid page .* expected 1 to \d+/);
            return;
          }
          expect(
            state.tools[2]?.execute({ table: "orders", page }),
          ).toMatchObject({ table: { page } });
        },
      ),
    );
  });

  it("refuses every page below 1 through the shared integer bound", () => {
    fc.assert(
      fc.property(mounted, fc.integer({ max: 0 }), (state, page) => {
        expect(() =>
          state.tools[2]?.execute({ table: "orders", page }),
        ).toThrow(/expected an integer >= 1/);
      }),
    );
  });
});
