import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { LIGHT_CHART_TOKENS } from "./chart-tokens.fixture";
import { AREA_PROPS, POINTS_PROPS } from "./to-map-option.fixture";
import { toMapOption } from "./to-map-option";
import type { MapAreaModel, MapPointsModel } from "./types";

/**
 * The option builder's invariants over generated models: every painted
 * region and point reaches the series, every colour comes from a ramp of at
 * least two stops, the strip spans the model, and no coordinate leaves the
 * projection.
 */

const regionArb = fc
  .record({
    id: fc.stringMatching(/^[A-Za-z]{1,8}$/),
    value: fc.double({ min: -1e6, max: 1e6, noNaN: true }),
  })
  .map((region) => region);

const areaModelArb: fc.Arbitrary<MapAreaModel> = fc
  .array(regionArb)
  .map((regions) => {
    const values = regions.map((region) => region.value);
    return {
      kind: "area",
      regions,
      min: values.length === 0 ? 0 : Math.min(...values),
      max: values.length === 0 ? 0 : Math.max(...values),
    };
  });

const pointArb = fc
  .record({
    lon: fc.double({ min: -180, max: 180, noNaN: true }),
    lat: fc.double({ min: -90, max: 90, noNaN: true }),
    value: fc.double({ min: -1e6, max: 1e6, noNaN: true }),
  })
  .map((point) => point);

const pointsModelArb: fc.Arbitrary<MapPointsModel> = fc
  .array(pointArb)
  .map((points) => {
    const values = points.map((point) => point.value);
    return {
      kind: "points",
      points,
      min: values.length === 0 ? null : Math.min(...values),
      max: values.length === 0 ? null : Math.max(...values),
    };
  });

/** The option as the loose recording bag these invariants read it through. */
type AreaProbe = {
  readonly series?: readonly {
    readonly map?: string;
    readonly data?: readonly {
      readonly name?: string;
      readonly value?: number;
    }[];
  }[];
  readonly visualMap?: {
    readonly min?: number;
    readonly max?: number;
    readonly text?: readonly string[];
    readonly inRange?: { readonly color?: readonly string[] };
  };
};

type PointsProbe = {
  readonly geo?: { readonly map?: string };
  readonly series?: readonly {
    readonly data?: readonly (readonly number[])[];
  }[];
  readonly visualMap?: { readonly dimension?: number };
};

describe("toMapOption invariants", () => {
  it("paints every region once, in the model's own order and span", () => {
    fc.assert(
      fc.property(areaModelArb, (model) => {
        // Act
        const option = toMapOption(
          model,
          "data/world.geojson",
          AREA_PROPS,
          LIGHT_CHART_TOKENS,
        ) as AreaProbe;

        // Assert
        expect(option.series?.[0]?.map).toBe("data/world.geojson");
        const data = option.series?.[0]?.data ?? [];
        expect(data).toHaveLength(model.regions.length);
        expect(data.map((item) => item.name)).toEqual(
          model.regions.map((region) => region.id),
        );
        for (const item of data) expect(Number.isFinite(item.value)).toBe(true);
        expect(option.visualMap?.min).toBe(model.min);
        expect(option.visualMap?.max).toBe(model.max);
        expect(
          (option.visualMap?.inRange?.color ?? []).length,
        ).toBeGreaterThanOrEqual(2);
      }),
    );
  });

  it("never labels a non-zero strip end as zero", () => {
    fc.assert(
      fc.property(
        fc.double({ min: 1, max: 1e9, noNaN: true }),
        fc.double({ min: 0, max: 1e9, noNaN: true }),
        (floor, spread) => {
          // Arrange
          const model: MapAreaModel = {
            kind: "area",
            regions: [
              { id: "Low", value: floor },
              { id: "High", value: floor + spread },
            ],
            min: floor,
            max: floor + spread,
          };

          // Act
          const option = toMapOption(
            model,
            "data/world.geojson",
            AREA_PROPS,
            LIGHT_CHART_TOKENS,
          ) as AreaProbe;

          // Assert
          const low = option.visualMap?.text?.[1] ?? "";
          const digits = low.replace(/[^0-9.]/g, "");
          expect(Number(digits)).toBeGreaterThan(0);
        },
      ),
    );
  });

  it("paints every point inside the projection, at its own coordinate", () => {
    fc.assert(
      fc.property(pointsModelArb, (model) => {
        // Act
        const option = toMapOption(
          model,
          "data/world.geojson",
          POINTS_PROPS,
          LIGHT_CHART_TOKENS,
        ) as PointsProbe;

        // Assert
        expect(option.geo?.map).toBe("data/world.geojson");
        const data = option.series?.[0]?.data ?? [];
        expect(data).toHaveLength(model.points.length);
        for (const [index, point] of model.points.entries()) {
          expect(data[index]?.[0]).toBeCloseTo(point.lon, 9);
          expect(data[index]?.[1]).toBeCloseTo(point.lat, 9);
          expect(data[index]?.[2]).toBeCloseTo(point.value!, 6);
        }
        expect(option.visualMap?.dimension).toBe(
          model.min === null ? undefined : 2,
        );
      }),
    );
  });
});
