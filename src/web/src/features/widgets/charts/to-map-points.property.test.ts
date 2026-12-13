import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { measureArb, toRow } from "./property-rows.fixture";
import { toMapPoints } from "./to-map-points";
import type { MapPointsSpec } from "./types";

/**
 * The point projection's invariants: a drawn point always has a coordinate
 * the projection can place and a finite number when the page colours it, the
 * span brackets what is painted, and junk never becomes a coordinate.
 */

const BOUND: MapPointsSpec = { lat: "lat", lon: "lon", value: "orders" };

/** A coordinate cell: a real one, one past the edge, or junk. */
const coordinateArb = fc.oneof(
  fc.double({ min: -200, max: 200, noNaN: true }),
  fc.integer({ min: -200, max: 200 }),
  fc.stringMatching(/^-?\d{1,3}$/),
  fc.constantFrom(null, undefined, "north", "", Number.NaN, Infinity),
);

type PointRow = {
  readonly lat: unknown;
  readonly lon: unknown;
  readonly orders: unknown;
};

const pointRowArb: fc.Arbitrary<PointRow> = fc.record({
  lat: coordinateArb,
  lon: coordinateArb,
  orders: measureArb,
});

/** A cell the projection reads as a finite coordinate. */
function expectedCoordinate(cell: unknown): number | undefined {
  if (typeof cell === "number") {
    return Number.isFinite(cell) ? cell : undefined;
  }
  if (typeof cell === "string" && cell.trim() !== "") {
    const n = Number(cell);
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}

function expectedValue(cell: unknown): number | undefined {
  const n = expectedCoordinate(cell);
  return n;
}

describe("toMapPoints invariants", () => {
  it("places every drawn point inside the projection, coloured when bound", () => {
    fc.assert(
      fc.property(fc.array(pointRowArb), (rows) => {
        // Act
        const model = toMapPoints(rows.map(toRow), BOUND);

        // Assert
        expect(model.points.length).toBeLessThanOrEqual(rows.length);
        for (const point of model.points) {
          expect(Math.abs(point.lat)).toBeLessThanOrEqual(90);
          expect(Math.abs(point.lon)).toBeLessThanOrEqual(180);
          expect(Number.isFinite(point.value)).toBe(true);
        }
        const values = model.points.map((point) => point.value as number);
        if (values.length === 0) {
          expect(model.min).toBeNull();
          expect(model.max).toBeNull();
          return;
        }
        expect(model.min).toBe(Math.min(...values));
        expect(model.max).toBe(Math.max(...values));
      }),
    );
  });

  it("draws exactly the rows with a placeable coordinate and a usable value", () => {
    fc.assert(
      fc.property(fc.array(pointRowArb), (rows) => {
        // Arrange
        const expected = rows.flatMap((row) => {
          const lat = expectedCoordinate(row.lat);
          const lon = expectedCoordinate(row.lon);
          const value = expectedValue(row.orders);
          if (lat === undefined || lon === undefined) return [];
          if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return [];
          if (value === undefined) return [];
          return [{ lon, lat, value }];
        });

        // Act
        const model = toMapPoints(rows.map(toRow), BOUND);

        // Assert
        expect(model.points).toEqual(expected);
      }),
    );
  });

  it("leaves every point uncoloured when the page binds no value", () => {
    fc.assert(
      fc.property(fc.array(pointRowArb), (rows) => {
        // Act
        const model = toMapPoints(rows.map(toRow), { lat: "lat", lon: "lon" });

        // Assert
        expect(model.min).toBeNull();
        expect(model.max).toBeNull();
        for (const point of model.points) expect(point.value).toBeNull();
      }),
    );
  });
});
