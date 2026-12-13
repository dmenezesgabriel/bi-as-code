import { describe, expect, it } from "vitest";
import type { Row } from "../../data/types";
import { ColumnError } from "../value/types";
import { toMapArea } from "./to-map-area";
import type { MapAreaSpec } from "./types";

const SPEC: MapAreaSpec = { id: "country", value: "revenue" };

/** The features a page's shape document names. */
const NAMES: ReadonlySet<string> = new Set(["Brazil", "Chile", "Peru"]);

function rows(...cells: readonly (readonly [unknown, unknown])[]): Row[] {
  return cells.map(([country, revenue]) => ({ country, revenue }));
}

describe("toMapArea", () => {
  it("keeps the rows whose id a feature names, with their values", () => {
    // Arrange
    const input = rows(["Brazil", 1200], ["Chile", 800]);

    // Act
    const model = toMapArea(input, SPEC, NAMES);

    // Assert
    expect(model).toEqual({
      kind: "area",
      regions: [
        { id: "Brazil", value: 1200 },
        { id: "Chile", value: 800 },
      ],
      min: 800,
      max: 1200,
    });
  });

  it("drops an id no feature names — a region with no shape has nothing to fill", () => {
    // Arrange
    const input = rows(["Atlantis", 100], ["Peru", 300]);

    // Act
    const model = toMapArea(input, SPEC, NAMES);

    // Assert
    expect(model.regions).toEqual([{ id: "Peru", value: 300 }]);
  });

  it("drops a row whose id or value cell names nothing", () => {
    // Arrange
    const input = rows(
      [null, 100],
      [undefined, 100],
      ["", 100],
      [{}, 100],
      ["Brazil", null],
      ["Chile", "many"],
      ["Peru", "12.5"],
    );

    // Act
    const model = toMapArea(input, SPEC, NAMES);

    // Assert
    expect(model.regions).toEqual([{ id: "Peru", value: 12.5 }]);
  });

  it("keeps one region per id, the last row winning, in the fence's order", () => {
    // Arrange
    const input = rows(["Chile", 1], ["Brazil", 2], ["Chile", 9]);

    // Act
    const model = toMapArea(input, SPEC, NAMES);

    // Assert
    expect(model.regions).toEqual([
      { id: "Chile", value: 9 },
      { id: "Brazil", value: 2 },
    ]);
    expect(model.min).toBe(2);
    expect(model.max).toBe(9);
  });

  it("counts a numeric id cell under its string form", () => {
    // Arrange
    const named: ReadonlySet<string> = new Set(["7"]);
    const input = rows([7, 4]);

    // Act
    const model = toMapArea(input, SPEC, named);

    // Assert
    expect(model.regions).toEqual([{ id: "7", value: 4 }]);
  });

  it("shows no region when nothing matches the shape", () => {
    // Arrange
    const input = rows(["Atlantis", 100]);

    // Act
    const model = toMapArea(input, SPEC, NAMES);

    // Assert
    expect(model).toEqual({ kind: "area", regions: [], min: 0, max: 0 });
  });

  it("shows no region for an empty result", () => {
    // Act
    const model = toMapArea([], SPEC, NAMES);

    // Assert
    expect(model).toEqual({ kind: "area", regions: [], min: 0, max: 0 });
  });

  it("names a column the result does not return, with the columns it does", () => {
    // Arrange
    const input: Row[] = [{ country: "Brazil", sales: 1 }];

    // Act
    const project = () => toMapArea(input, SPEC, NAMES);

    // Assert
    expect(project).toThrow(ColumnError);
    expect(project).toThrow(
      'column "revenue" is not in the result — available: country, sales',
    );
  });
});
