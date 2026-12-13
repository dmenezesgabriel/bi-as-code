import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { MapSourceError, parseMapGeoJson } from "./map-geojson";

/**
 * The reader's invariants over generated documents: the names are exactly
 * the features' non-empty string or number cells for the bound property, and
 * a document with none of them is refused rather than drawn empty.
 */

/** A property cell a feature may carry. */
const cellArb = fc.oneof(
  fc.stringMatching(/^[a-z]{0,4}$/),
  fc.integer({ min: -99, max: 99 }),
  fc.constantFrom(null, undefined, {}, [], true),
);

const featureArb = fc.record({
  properties: fc.record({ name: cellArb }),
});

function text(features: readonly unknown[]): string {
  return JSON.stringify({
    type: "FeatureCollection",
    features: features.map((properties) => ({
      type: "Feature",
      ...(properties as Record<string, unknown>),
    })),
  });
}

/** The name a generated cell contributes, by the documented rule. */
function expectedName(cell: unknown): string | undefined {
  if (typeof cell === "number") return String(cell);
  if (typeof cell === "string" && cell !== "") return cell;
  return undefined;
}

describe("parseMapGeoJson invariants", () => {
  it("names exactly the non-empty cells of the bound property", () => {
    fc.assert(
      fc.property(fc.array(featureArb, { minLength: 1 }), (features) => {
        // Arrange
        const expected = new Set(
          features.flatMap((feature) => {
            const name = expectedName(feature.properties.name);
            return name === undefined ? [] : [name];
          }),
        );

        // Act
        const parse = () =>
          parseMapGeoJson(text(features), "data/g.geojson", "name");

        // Assert
        if (expected.size === 0) {
          expect(parse).toThrow(MapSourceError);
          return;
        }
        expect([...parse().featureNames].sort()).toEqual([...expected].sort());
      }),
    );
  });

  it("refuses a document without features instead of drawing an empty map", () => {
    fc.assert(
      fc.property(fc.array(featureArb), (features) => {
        // Arrange
        const parse = () =>
          parseMapGeoJson(text(features), "data/g.geojson", "missing");

        // Act + Assert
        expect(parse).toThrow(MapSourceError);
      }),
    );
  });
});
