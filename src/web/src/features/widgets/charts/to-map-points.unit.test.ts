import { describe, expect, it } from "vitest";
import type { Row } from "../../data/types";
import { ColumnError } from "../value/types";
import { toMapPoints } from "./to-map-points";
import type { MapPointsSpec } from "./types";

const SPEC: MapPointsSpec = { lat: "lat", lon: "lon" };
const COLOURED: MapPointsSpec = { lat: "lat", lon: "lon", value: "orders" };

function rows(...cells: readonly Row[]): Row[] {
  return [...cells];
}

describe("toMapPoints", () => {
  it("places each row at its coordinate, in the fence's order", () => {
    // Arrange
    const input = rows({ lat: -23.5, lon: -46.6 }, { lat: "40.7", lon: "-74" });

    // Act
    const model = toMapPoints(input, SPEC);

    // Assert
    expect(model).toEqual({
      kind: "points",
      points: [
        { lon: -46.6, lat: -23.5, value: null },
        { lon: -74, lat: 40.7, value: null },
      ],
      min: null,
      max: null,
    });
  });

  it("drops a coordinate outside the projection or not a number", () => {
    // Arrange
    const input = rows(
      { lat: 91, lon: 0 },
      { lat: -91, lon: 0 },
      { lat: 0, lon: 181 },
      { lat: 0, lon: -181 },
      { lat: "north", lon: 0 },
      { lat: null, lon: 0 },
      { lat: 10, lon: 10 },
    );

    // Act
    const model = toMapPoints(input, SPEC);

    // Assert
    expect(model.points).toEqual([{ lon: 10, lat: 10, value: null }]);
  });

  it("colours the points when a value is bound, spanning what it paints", () => {
    // Arrange
    const input = rows(
      { lat: 1, lon: 2, orders: 40 },
      { lat: 3, lon: 4, orders: 10 },
    );

    // Act
    const model = toMapPoints(input, COLOURED);

    // Assert
    expect(model.points).toEqual([
      { lon: 2, lat: 1, value: 40 },
      { lon: 4, lat: 3, value: 10 },
    ]);
    expect(model.min).toBe(10);
    expect(model.max).toBe(40);
  });

  it("drops a row whose bound value is not a number — an uncoloured point would read as missing", () => {
    // Arrange
    const input = rows(
      { lat: 1, lon: 2, orders: null },
      { lat: 3, lon: 4, orders: "many" },
      { lat: 5, lon: 6, orders: 3 },
    );

    // Act
    const model = toMapPoints(input, COLOURED);

    // Assert
    expect(model.points).toEqual([{ lon: 6, lat: 5, value: 3 }]);
  });

  it("shows no point for an empty or unplaceable result", () => {
    // Act
    const empty = toMapPoints([], COLOURED);
    const unplaceable = toMapPoints(
      rows({ lat: 99, lon: 0, orders: 1 }),
      COLOURED,
    );

    // Assert
    expect(empty).toEqual({ kind: "points", points: [], min: null, max: null });
    expect(unplaceable).toEqual({
      kind: "points",
      points: [],
      min: null,
      max: null,
    });
  });

  it("names the coordinate column the result does not return", () => {
    // Arrange
    const input: Row[] = [{ latitude: 1, lon: 2 }];

    // Act
    const project = () => toMapPoints(input, SPEC);

    // Assert
    expect(project).toThrow(ColumnError);
    expect(project).toThrow(
      'column "lat" is not in the result — available: latitude, lon',
    );
  });
});
