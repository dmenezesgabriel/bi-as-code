import { describe, expect, it } from "vitest";
import { mapDocumentUrl, MapSourceError, parseMapGeoJson } from "./map-geojson";

/** A one-feature collection for cases that only need a parseable document. */
const ONE_FEATURE = collection([feature({ name: "West" })]);

function collection(features: readonly unknown[]): string {
  return JSON.stringify({ type: "FeatureCollection", features });
}

function feature(properties: Record<string, unknown>): unknown {
  return {
    type: "Feature",
    properties,
    geometry: { type: "Point", coordinates: [0, 0] },
  };
}

describe("parseMapGeoJson", () => {
  it("names every feature by the property, under the source's own name", () => {
    // Arrange
    const text = collection([
      feature({ name: "West" }),
      feature({ name: "North" }),
    ]);

    // Act
    const map = parseMapGeoJson(text, "data/world.geojson", "name");

    // Assert
    expect(map.name).toBe("data/world.geojson");
    expect(map.source).toBe("data/world.geojson");
    expect([...map.featureNames]).toEqual(["West", "North"]);
    expect(map.document.features).toHaveLength(2);
  });

  it("reads a numeric property as its string form, the way a row cell is named", () => {
    // Arrange
    const text = collection([feature({ id: 7 }), feature({ id: "7" })]);

    // Act
    const map = parseMapGeoJson(text, "data/ids.geojson", "id");

    // Assert
    expect([...map.featureNames]).toEqual(["7"]);
  });

  it("skips a feature whose property cell names no region", () => {
    // Arrange
    const text = collection([
      feature({ name: "West" }),
      feature({ name: "" }),
      feature({ name: null }),
      feature({ other: "X" }),
      { type: "Feature" },
    ]);

    // Act
    const map = parseMapGeoJson(text, "data/world.geojson", "name");

    // Assert
    expect([...map.featureNames]).toEqual(["West"]);
  });

  it("reports a feature collection with no matching property, listing the ones it carries", () => {
    // Arrange
    const text = collection([feature({ NAME: "West", CONTINENT: "Europe" })]);

    // Act
    const parse = () => parseMapGeoJson(text, "data/world.geojson", "name");

    // Assert
    expect(parse).toThrow(MapSourceError);
    expect(parse).toThrow(
      'data/world.geojson: has no feature with a "name" property — its properties: NAME, CONTINENT',
    );
  });

  it.each([
    ["not json", "is not valid JSON"],
    ["[]", "is not a GeoJSON object"],
    ['{"type":"Feature"}', 'is not a FeatureCollection (type: "Feature")'],
    ['"a string"', "is not a GeoJSON object"],
    ['{"type":"FeatureCollection"}', "has no features"],
    ['{"type":"FeatureCollection","features":[]}', "has no features"],
  ])("rejects %s", (text, detail) => {
    // Arrange
    const parse = () => parseMapGeoJson(text, "data/x.geojson", "name");

    // Act + Assert
    expect(parse).toThrow(MapSourceError);
    expect(parse).toThrow(`data/x.geojson: ${detail}`);
  });

  it("names the source on the error, so a page with two maps says which file", () => {
    // Arrange + Act
    try {
      parseMapGeoJson(ONE_FEATURE, "data/broken.geojson", "code");
      expect.unreachable("a document without features must throw");
    } catch (error) {
      // Assert
      expect(error).toBeInstanceOf(MapSourceError);
      expect((error as MapSourceError).source).toBe("data/broken.geojson");
    }
  });
});

describe("mapDocumentUrl", () => {
  it.each([
    ["/", "/data/world.geojson"],
    ["/sales/", "/sales/data/world.geojson"],
    ["/sales", "/sales/data/world.geojson"],
  ])("resolves the source under the base %s", (base, expected) => {
    // Arrange + Act
    const url = mapDocumentUrl("data/world.geojson", base);

    // Assert
    expect(url).toBe(expected);
  });
});
