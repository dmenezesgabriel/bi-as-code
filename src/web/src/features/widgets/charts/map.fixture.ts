import type { Row } from "../../data/types";
import type { SqlBlock } from "../../pages/types";
import { MapSourceError, parseMapGeoJson, type MapLoader } from "./map-geojson";

/** The document a page's map names — a project file, as the tag spells it. */
export const MAP_SOURCE = "data/regions.geojson";

/** One square region, so a story draws real polygons instead of dots. */
function square(name: string, x: number, y: number): unknown {
  return {
    type: "Feature",
    properties: { name },
    geometry: {
      type: "Polygon",
      coordinates: [
        [
          [x, y],
          [x, y + 10],
          [x + 10, y + 10],
          [x + 10, y],
          [x, y],
        ],
      ],
    },
  };
}

/** The shape document behind every map fixture: three regions side by side. */
const REGION_SHAPES = {
  type: "FeatureCollection",
  features: [
    square("West", 0, 0),
    square("North", 12, 0),
    square("Overseas", 24, 0),
  ],
};

/** The same three regions under a property named `NAME`, as a Census file has. */
export const NAMED_SHAPES = JSON.stringify({
  type: "FeatureCollection",
  features: REGION_SHAPES.features.map((item) => ({
    ...(item as { properties: { name: string } }),
    properties: {
      NAME: (item as { properties: { name: string } }).properties.name,
    },
  })),
});

/** The fence a choropleth reads: one row per region. */
export const REVENUE_BY_REGION: SqlBlock = {
  name: "revenue_by_region",
  sql: "select region, revenue from regions",
};

/** Two painted regions, one id the shapes do not name, and room in the strip. */
export const REGION_ROWS: Row[] = [
  { region: "West", revenue: 1200 },
  { region: "North", revenue: 800 },
  { region: "Nowhere", revenue: 400 },
];

/** The fence a point layer reads: one row per place. */
export const ORDERS_BY_CITY: SqlBlock = {
  name: "orders_by_city",
  sql: "select city, lat, lon, orders from cities",
};

/**
 * Three cities inside the fixture shapes' own bounds, so a story paints the
 * dots — plus one at a latitude no projection can place, which is dropped.
 */
export const CITY_ROWS: Row[] = [
  { city: "São Paulo", lat: 4, lon: 4, orders: 42 },
  { city: "New York", lat: 5, lon: 16, orders: 18 },
  { city: "Nowhere", lat: 91, lon: 0, orders: 7 },
];

/**
 * The loader every map story and unit test hands the widget: it parses the
 * fixture document and remembers what it was asked for, so an assertion can
 * see the page's path and property reach the seam. `registerMap` still runs
 * on the real echarts, so the chart paints the fixture's polygons.
 */
export class FakeMapLoader {
  readonly calls: { readonly source: string; readonly feature: string }[] = [];
  readonly load: MapLoader;

  constructor(text: string = JSON.stringify(REGION_SHAPES)) {
    this.load = async (source, feature) => {
      this.calls.push({ source, feature });
      return parseMapGeoJson(text, source, feature);
    };
  }
}

/**
 * A loader whose document cannot be read — the map's error face names the
 * file and the reason. Accepts whenever the test wants the answer.
 */
export class BrokenMapLoader {
  readonly load: MapLoader;

  constructor(
    private readonly settle: Promise<void> = Promise.resolve(),
    source = MAP_SOURCE,
    detail = "answered HTTP 404",
  ) {
    this.load = async () => {
      await this.settle;
      throw new MapSourceError(source, detail);
    };
  }
}
