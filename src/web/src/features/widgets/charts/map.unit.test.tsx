import { cleanup, screen, waitFor } from "@testing-library/react";
import * as echarts from "echarts/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithRegistry } from "../value/registry-harness";
import { MapWidget } from "./map";
import {
  BrokenMapLoader,
  CITY_ROWS,
  FakeMapLoader,
  MAP_SOURCE,
  ORDERS_BY_CITY,
  REGION_ROWS,
  REVENUE_BY_REGION,
} from "./map.fixture";
import { dbWith, readyHost } from "./series-chart.fixture";
import type { EChartHostElement, MapProps } from "./types";

const loader = new FakeMapLoader().load;

const AREA: MapProps = {
  data: "revenue_by_region",
  geojson: MAP_SOURCE,
  id: "region",
  value: "revenue",
  loader,
};

const POINTS: MapProps = {
  data: "orders_by_city",
  geojson: MAP_SOURCE,
  lat: "lat",
  lon: "lon",
  value: "orders",
  loader,
};

/** The option a chart host has applied, as these cases read it. */
interface MapProbe {
  series?: { type?: string; map?: string; data?: unknown[] }[];
  geo?: { map?: string }[];
}

function appliedOption(): MapProbe {
  const host = document.querySelector<EChartHostElement>(
    "[data-echarts-theme]",
  );
  const instance = host?.echartsInstance;
  expect(instance).toBeDefined();
  return instance!.getOption() as MapProbe;
}

afterEach(cleanup);

// jsdom reports no layout; the geo coordinate system inverts its transform,
// which a zero-width box makes singular. Give every host a box.
beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(800);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(300);
});

describe("<Map> choropleth", () => {
  it("fills the shapes the document names, one region per matched row", async () => {
    // Arrange + Act
    renderWithRegistry(<MapWidget {...AREA} renderer="svg" />, {
      db: dbWith(REGION_ROWS),
      blocks: [REVENUE_BY_REGION],
    });

    // Assert
    const host = await readyHost(document, 15000);
    expect(host).toHaveAttribute("aria-label", "map of revenue by region");
    const option = appliedOption();
    expect(option.series?.[0]?.type).toBe("map");
    expect(option.series?.[0]?.map).toBe(MAP_SOURCE);
    // echarts resolves the series against every registered region, so the
    // assertion reads the painted values: the two matched rows carry theirs,
    // the unmatched row and the unmatched shape carry none.
    const painted = new Map(
      (option.series?.[0]?.data as { name?: string; value?: unknown }[]).map(
        (item) => [item.name, item.value],
      ),
    );
    expect(painted.get("West")).toBe(1200);
    expect(painted.get("North")).toBe(800);
    expect(painted.has("Nowhere")).toBe(false);
    expect(Number.isFinite(painted.get("Overseas"))).toBe(false);
  });

  it("shows the loading face until the document lands, then the map", async () => {
    // Arrange
    let land = (): void => {};
    const gate = new Promise<void>((resolve) => {
      land = resolve;
    });
    const slow = new BrokenMapLoader(gate);

    // Act
    renderWithRegistry(
      <MapWidget {...AREA} loader={slow.load} renderer="svg" />,
      {
        db: dbWith(REGION_ROWS),
        blocks: [REVENUE_BY_REGION],
      },
    );

    // Assert
    expect(screen.getByRole("status")).toBeDefined();
    land();
    await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
    await readyHost(document, 15000);
  });

  it("names the file and the reason when the document cannot be read", async () => {
    // Arrange
    const broken = new BrokenMapLoader(
      Promise.resolve(),
      "data/broken.geojson",
      "answered HTTP 404",
    );

    // Act
    renderWithRegistry(
      <MapWidget
        {...AREA}
        geojson="data/broken.geojson"
        loader={broken.load}
        renderer="svg"
      />,
      { db: dbWith(REGION_ROWS), blocks: [REVENUE_BY_REGION] },
    );

    // Assert
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("data/broken.geojson: answered HTTP 404");
  });

  it("names a property no feature carries", async () => {
    // Arrange
    const nameless = new FakeMapLoader(
      JSON.stringify({
        type: "FeatureCollection",
        features: [{ type: "Feature", properties: { NAME: "West" } }],
      }),
    );

    // Act
    renderWithRegistry(
      <MapWidget
        {...AREA}
        geojson="data/nameless.geojson"
        loader={nameless.load}
        renderer="svg"
      />,
      { db: dbWith(REGION_ROWS), blocks: [REVENUE_BY_REGION] },
    );

    // Assert
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(
      'data/nameless.geojson: has no feature with a "name" property — its properties: NAME',
    );
  });

  it("shows 0 rows when no row names a shape", async () => {
    // Arrange
    const elsewhere = [{ region: "Nowhere", revenue: 1 }];

    // Act
    renderWithRegistry(<MapWidget {...AREA} renderer="svg" />, {
      db: dbWith(elsewhere),
      blocks: [REVENUE_BY_REGION],
    });

    // Assert
    await waitFor(() =>
      expect(document.querySelector("[data-chart-empty]")).not.toBeNull(),
    );
  });

  it("names the column the rows do not return", async () => {
    // Arrange
    const wrong = [{ region: "West", sales: 1 }];

    // Act
    renderWithRegistry(<MapWidget {...AREA} renderer="svg" />, {
      db: dbWith(wrong),
      blocks: [REVENUE_BY_REGION],
    });

    // Assert
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(
      'column "revenue" is not in the result — available: region, sales',
    );
  });

  it("asks the loader for the page's path and property", async () => {
    // Arrange
    const spy = new FakeMapLoader();

    // Act
    renderWithRegistry(
      <MapWidget {...AREA} loader={spy.load} feature="NAME" renderer="svg" />,
      { db: dbWith(REGION_ROWS), blocks: [REVENUE_BY_REGION] },
    );

    // Assert
    await waitFor(() =>
      expect(spy.calls).toEqual([{ source: MAP_SOURCE, feature: "NAME" }]),
    );
  });
});

describe("<Map> point layer", () => {
  it("draws a dot per placeable row on the document's coordinate", async () => {
    // Act
    renderWithRegistry(<MapWidget {...POINTS} renderer="svg" />, {
      db: dbWith(CITY_ROWS),
      blocks: [ORDERS_BY_CITY],
    });

    // Assert
    await readyHost(document, 15000);
    const option = appliedOption();
    expect(option.geo?.[0]?.map).toBe(MAP_SOURCE);
    expect(option.series?.[0]?.type).toBe("scatter");
    expect(option.series?.[0]?.data).toEqual([
      [-46.63, -23.55, 42],
      [-74, 40.71, 18],
    ]);
  });

  it("paints the dots in one colour when the page binds no measure", async () => {
    // Arrange
    const plain: MapProps = { ...POINTS, value: undefined };

    // Act
    renderWithRegistry(<MapWidget {...plain} renderer="svg" />, {
      db: dbWith(CITY_ROWS),
      blocks: [ORDERS_BY_CITY],
    });

    // Assert
    await readyHost(document, 15000);
    expect(appliedOption().series?.[0]?.data).toEqual([
      [-46.63, -23.55],
      [-74, 40.71],
    ]);
  });
});

describe("<Map> misuse", () => {
  it("says what a tag with no layer is missing", async () => {
    // Arrange
    const bare: MapProps = {
      data: "revenue_by_region",
      geojson: MAP_SOURCE,
      loader,
    };

    // Act
    renderWithRegistry(<MapWidget {...bare} renderer="svg" />, {
      db: dbWith(REGION_ROWS),
      blocks: [REVENUE_BY_REGION],
    });

    // Assert
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(
      "Map: names no layer — set id and value for regions, or lat and lon for points",
    );
  });

  it("names the half a point tag is missing", async () => {
    // Arrange
    const half: MapProps = {
      data: "orders_by_city",
      geojson: MAP_SOURCE,
      lat: "lat",
      loader,
    };

    // Act
    renderWithRegistry(<MapWidget {...half} renderer="svg" />, {
      db: dbWith(CITY_ROWS),
      blocks: [ORDERS_BY_CITY],
    });

    // Assert
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(
      'Map: lat "lat" needs lon: the coordinate columns come as a pair',
    );
  });

  it("refuses a tag that binds both layers", async () => {
    // Arrange
    const both: MapProps = { ...AREA, lat: "lat", lon: "lon" };

    // Act
    renderWithRegistry(<MapWidget {...both} renderer="svg" />, {
      db: dbWith(REGION_ROWS),
      blocks: [REVENUE_BY_REGION],
    });

    // Assert
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("one <Map> draws one layer");
  });
});

describe("<Map> registration", () => {
  it("registers the shapes under the page's path, and re-reads no file", async () => {
    // Arrange
    const first = new FakeMapLoader();
    const second = new FakeMapLoader();

    // Act
    renderWithRegistry(
      <MapWidget {...AREA} loader={first.load} renderer="svg" />,
      {
        db: dbWith(REGION_ROWS),
        blocks: [REVENUE_BY_REGION],
      },
    );
    await readyHost(document, 15000);
    cleanup();
    renderWithRegistry(
      <MapWidget {...AREA} loader={second.load} renderer="svg" />,
      {
        db: dbWith(REGION_ROWS),
        blocks: [REVENUE_BY_REGION],
      },
    );
    await readyHost(document, 15000);

    // Assert
    expect(echarts.getMap(MAP_SOURCE)).toBeDefined();
    expect(second.calls).toEqual([]);
  });
});
