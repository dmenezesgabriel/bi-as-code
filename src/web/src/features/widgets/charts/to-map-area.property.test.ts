import { describe, expect, it } from "vitest";
import fc from "fast-check";
import {
  categoryCellArb,
  measureArb,
  toRow,
  type CategoryCell,
  type MeasureCell,
} from "./property-rows.fixture";
import { toMapArea } from "./to-map-area";
import type { MapAreaSpec } from "./types";

/**
 * The choropleth projection's invariants, not one example: only features
 * draw, each name draws once, the strip spans exactly what is painted, and
 * the projection is a function of its rows.
 */

const SPEC: MapAreaSpec = { id: "country", value: "revenue" };

/** The names the generated shape document carries — half the row cells hit. */
const NAMES: ReadonlySet<string> = new Set(["w", "n", "x2", "-3", "5"]);

type AreaRow = {
  readonly country: CategoryCell;
  readonly revenue: MeasureCell;
};

const areaRowArb: fc.Arbitrary<AreaRow> = fc.record({
  country: categoryCellArb,
  revenue: measureArb,
});

/** The value a generated row should contribute, by the documented rule. */
function expectedValue(cell: MeasureCell): number | undefined {
  if (typeof cell === "number") {
    return Number.isFinite(cell) ? cell : undefined;
  }
  if (typeof cell === "string" && cell.trim() !== "") {
    const n = Number(cell);
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}

describe("toMapArea invariants", () => {
  it("draws only named features, once each, with a span around what it paints", () => {
    fc.assert(
      fc.property(fc.array(areaRowArb), (rows) => {
        // Act
        const model = toMapArea(rows.map(toRow), SPEC, NAMES);

        // Assert
        const ids = model.regions.map((region) => region.id);
        expect(new Set(ids).size).toBe(ids.length);
        for (const id of ids) expect(NAMES.has(id)).toBe(true);
        for (const { value } of model.regions) {
          expect(Number.isFinite(value)).toBe(true);
        }
        const values = model.regions.map((region) => region.value);
        if (values.length === 0) {
          expect(model.min).toBe(0);
          expect(model.max).toBe(0);
          return;
        }
        expect(model.min).toBe(Math.min(...values));
        expect(model.max).toBe(Math.max(...values));
        expect(model.min).toBeLessThanOrEqual(model.max);
      }),
    );
  });

  it("keeps the fence's first-appearance order and the last row's value", () => {
    fc.assert(
      fc.property(fc.array(areaRowArb, { minLength: 1 }), (rows) => {
        // Arrange
        const expected = new Map<string, number>();
        for (const row of rows) {
          const name = row.country === null ? undefined : String(row.country);
          const value = expectedValue(row.revenue);
          if (name === undefined || name === "" || value === undefined)
            continue;
          if (!NAMES.has(name)) continue;
          expected.set(name, value);
        }

        // Act
        const model = toMapArea(rows.map(toRow), SPEC, NAMES);

        // Assert
        expect(model.regions).toEqual(
          [...expected].map(([id, value]) => ({ id, value })),
        );
      }),
    );
  });

  it("is deterministic: the same rows project to the same model", () => {
    fc.assert(
      fc.property(fc.array(areaRowArb), (rows) => {
        // Arrange
        const input = rows.map(toRow);

        // Act
        const first = toMapArea(input, SPEC, NAMES);
        const second = toMapArea(input, SPEC, NAMES);

        // Assert
        expect(first).toEqual(second);
      }),
    );
  });

  it("draws nothing from no rows", () => {
    // Act
    const model = toMapArea([], SPEC, NAMES);

    // Assert
    expect(model).toEqual({ kind: "area", regions: [], min: 0, max: 0 });
  });
});
