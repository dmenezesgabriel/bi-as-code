import { describe, expect, it } from "vitest";
import { LIGHT_CHART_TOKENS } from "./chart-tokens.fixture";
import {
  AREA_MODEL as AREA,
  AREA_PROPS,
  POINTS_MODEL as POINTS,
  POINTS_PROPS,
} from "./to-map-option.fixture";
import { toMapOption } from "./to-map-option";
import type { MapAreaModel, MapPointsModel, MapProps } from "./types";

/** The option as the loose recording bag a test reads it through. */
type Probe = {
  readonly series?: readonly {
    readonly type?: string;
    readonly map?: string;
    readonly nameProperty?: string;
    readonly roam?: boolean;
    readonly zoom?: number;
    readonly left?: number;
    readonly bottom?: number;
    readonly coordinateSystem?: string;
    readonly symbolSize?: number;
    readonly label?: { readonly show?: boolean };
    readonly emphasis?: { readonly label?: { readonly show?: boolean } };
    readonly itemStyle?: {
      readonly color?: string;
      readonly areaColor?: string;
    };
    readonly data?: readonly unknown[];
  }[];
  readonly geo?: {
    readonly map?: string;
    readonly nameProperty?: string;
    readonly roam?: boolean;
    readonly zoom?: number;
    readonly left?: number;
    readonly bottom?: number;
    readonly itemStyle?: { readonly areaColor?: string };
  };
  readonly visualMap?: {
    readonly min?: number;
    readonly max?: number;
    readonly dimension?: number;
    readonly text?: readonly string[];
    readonly formatter?: (value: unknown) => string;
    readonly inRange?: { readonly color?: readonly string[] };
  };
  readonly aria?: { readonly label?: { readonly description?: string } };
  readonly tooltip?: { readonly formatter?: (param: unknown) => string };
};

function probe(option: ReturnType<typeof toMapOption>): Probe {
  return option as Probe;
}

describe("toMapOption — choropleth", () => {
  it("draws one map series over the registered shapes, one datum per region", () => {
    // Act
    const option = probe(
      toMapOption(AREA, "data/world.geojson", AREA_PROPS, LIGHT_CHART_TOKENS),
    );

    // Assert
    expect(option.series).toHaveLength(1);
    expect(option.series?.[0]?.type).toBe("map");
    expect(option.series?.[0]?.map).toBe("data/world.geojson");
    expect(option.series?.[0]?.data).toEqual([
      { name: "West", value: 10 },
      { name: "North", value: 30 },
    ]);
    expect(option.series?.[0]?.label?.show).toBe(false);
    expect(option.series?.[0]?.emphasis?.label?.show).toBe(true);
  });

  it("colours the regions through a strip spanning exactly what they paint", () => {
    // Act
    const option = probe(
      toMapOption(AREA, "data/world.geojson", AREA_PROPS, LIGHT_CHART_TOKENS),
    );

    // Assert
    expect(option.visualMap).toBeDefined();
    expect(option.visualMap?.min).toBe(10);
    expect(option.visualMap?.max).toBe(30);
    expect(option.visualMap?.text).toEqual(["30", "10"]);
    expect(option.visualMap?.inRange?.color?.length).toBeGreaterThanOrEqual(2);
  });

  it("scales each strip end by its own magnitude, so a 38k floor never reads 0.0M", () => {
    // Arrange
    const model: MapAreaModel = {
      kind: "area",
      regions: [
        { id: "Nigeria", value: 38_000 },
        { id: "United States of America", value: 1_204_000 },
      ],
      min: 38_000,
      max: 1_204_000,
    };

    // Act
    const option = probe(
      toMapOption(model, "data/world.geojson", AREA_PROPS, LIGHT_CHART_TOKENS),
    );

    // Assert
    expect(option.visualMap?.text).toEqual(["1.2M", "38k"]);
    expect(option.visualMap?.formatter?.(300_000)).toBe("300k");
  });

  it("hides the strip and gives the map the whole host when legend is false", () => {
    // Act
    const option = probe(
      toMapOption(
        AREA,
        "data/world.geojson",
        { ...AREA_PROPS, legend: false },
        LIGHT_CHART_TOKENS,
      ),
    );

    // Assert
    expect(option.visualMap).toBeUndefined();
    expect(option.series?.[0]?.bottom).toBe(8);
  });

  it("fits the map inside the host and leaves the strip's foot alone", () => {
    // Act
    const option = probe(
      toMapOption(AREA, "data/world.geojson", AREA_PROPS, LIGHT_CHART_TOKENS),
    );

    // Assert
    expect(option.series?.[0]).toMatchObject({ left: 8, bottom: 48 });
  });

  it("does not move unless the page asks: no roam, no zoom", () => {
    // Act
    const still = probe(
      toMapOption(AREA, "data/world.geojson", AREA_PROPS, LIGHT_CHART_TOKENS),
    );
    const moving = probe(
      toMapOption(
        AREA,
        "data/world.geojson",
        { ...AREA_PROPS, roam: true, zoom: 2 },
        LIGHT_CHART_TOKENS,
      ),
    );

    // Assert
    expect(still.series?.[0]?.roam).toBe(false);
    expect(still.series?.[0]?.zoom).toBeUndefined();
    expect(moving.series?.[0]?.roam).toBe(true);
    expect(moving.series?.[0]?.zoom).toBe(2);
  });

  it("names the region property only when the page overrides it", () => {
    // Act
    const plain = probe(toMapOption(AREA, "m", AREA_PROPS, LIGHT_CHART_TOKENS));
    const named = probe(
      toMapOption(
        AREA,
        "m",
        { ...AREA_PROPS, feature: "NAME" },
        LIGHT_CHART_TOKENS,
      ),
    );

    // Assert
    expect(plain.series?.[0]?.nameProperty).toBeUndefined();
    expect(named.series?.[0]?.nameProperty).toBe("NAME");
  });

  it("describes itself for a screen reader with the measure and the id column", () => {
    // Act
    const option = probe(
      toMapOption(AREA, "m", AREA_PROPS, LIGHT_CHART_TOKENS),
    );

    // Assert
    expect(option.aria?.label?.description).toBe("map of revenue by country");
  });

  it("formats the strip's ends, the tooltip and the region's value with valueFmt", () => {
    // Act
    const option = probe(
      toMapOption(
        AREA,
        "m",
        { ...AREA_PROPS, valueFmt: "usd0" },
        LIGHT_CHART_TOKENS,
      ),
    );

    // Assert
    expect(option.visualMap?.text).toEqual(["$30", "$10"]);
    expect(option.tooltip?.formatter?.({ name: "West", value: 10 })).toBe(
      "<b>West</b><br/>revenue: $10",
    );
  });

  it("escapes the region name and the column name — both are data", () => {
    // Act
    const option = probe(
      toMapOption(AREA, "m", AREA_PROPS, LIGHT_CHART_TOKENS),
    );

    // Assert
    expect(
      option.tooltip?.formatter?.({ name: "<img src=x onerror=1>", value: 10 }),
    ).toBe("<b>&lt;img src=x onerror=1&gt;</b><br/>revenue: 10");
  });
});

describe("toMapOption — point layer", () => {
  it("puts the dots on the shapes' coordinate, one per point", () => {
    // Act
    const option = probe(
      toMapOption(POINTS, "m", POINTS_PROPS, LIGHT_CHART_TOKENS),
    );

    // Assert
    expect(option.geo?.map).toBe("m");
    expect(option.series?.[0]?.type).toBe("scatter");
    expect(option.series?.[0]?.coordinateSystem).toBe("geo");
    expect(option.series?.[0]?.data).toEqual([
      [-46.6, -23.5, 40],
      [-74, 40.7, 10],
    ]);
    expect(option.series?.[0]?.symbolSize).toBe(6);
  });

  it("colours the dots by the third value of each tuple", () => {
    // Act
    const option = probe(
      toMapOption(POINTS, "m", POINTS_PROPS, LIGHT_CHART_TOKENS),
    );

    // Assert
    expect(option.visualMap?.dimension).toBe(2);
    expect(option.visualMap?.min).toBe(10);
    expect(option.visualMap?.max).toBe(40);
    expect(option.series?.[0]?.itemStyle?.color).toBeUndefined();
  });

  it("paints every dot in the first series colour when no value is bound", () => {
    // Arrange
    const uncoloured: MapPointsModel = {
      kind: "points",
      points: POINTS.points.map((point) => ({ ...point, value: null })),
      min: null,
      max: null,
    };
    const props: MapProps = {
      data: "orders",
      geojson: "m",
      lat: "lat",
      lon: "lon",
    };

    // Act
    const option = probe(
      toMapOption(uncoloured, "m", props, LIGHT_CHART_TOKENS),
    );

    // Assert
    expect(option.visualMap).toBeUndefined();
    expect(option.series?.[0]?.itemStyle?.color).toBe(
      LIGHT_CHART_TOKENS.series[0],
    );
    expect(option.aria?.label?.description).toBe(
      "map of points at lat and lon",
    );
  });

  it("reads a point out as its coordinate, latitude first, then the value", () => {
    // Act
    const option = probe(
      toMapOption(POINTS, "m", POINTS_PROPS, LIGHT_CHART_TOKENS),
    );

    // Assert
    expect(option.tooltip?.formatter?.({ value: [-46.6, -23.5, 40] })).toBe(
      "<b>-23.5, -46.6</b><br/>orders: 40",
    );
  });

  it("leaves the value row off a point tooltip when no measure is bound", () => {
    // Arrange
    const props: MapProps = {
      data: "orders",
      geojson: "m",
      lat: "lat",
      lon: "lon",
    };

    // Act
    const option = probe(toMapOption(POINTS, "m", props, LIGHT_CHART_TOKENS));

    // Assert
    expect(option.tooltip?.formatter?.({ value: [-46.6, -23.5] })).toBe(
      "<b>-23.5, -46.6</b>",
    );
  });

  it("describes itself with the measure and the coordinate columns", () => {
    // Act
    const option = probe(
      toMapOption(POINTS, "m", POINTS_PROPS, LIGHT_CHART_TOKENS),
    );

    // Assert
    expect(option.aria?.label?.description).toBe(
      "map of orders at lat and lon",
    );
  });
});
