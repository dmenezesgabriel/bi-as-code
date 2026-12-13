import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import {
  withQueryData,
  withThemeMode,
} from "../../../../.storybook/decorators";
import { MapWidget } from "./map";
import {
  BrokenMapLoader,
  CITY_ROWS,
  FakeMapLoader,
  MAP_SOURCE,
  NAMED_SHAPES,
  ORDERS_BY_CITY,
  REGION_ROWS,
  REVENUE_BY_REGION,
} from "./map.fixture";
import {
  appliedOption,
  dbWith,
  expectHeading,
  expectHostHeight,
  expectSvgHost,
  readyHost,
  tooltipFormatter,
} from "./series-chart.fixture";
import {
  expectDarkTheme,
  expectNoRowsFace,
} from "./series-chart-plays.fixture";
import type { MapProps } from "./types";

const REGIONS = [withQueryData([REVENUE_BY_REGION], dbWith(REGION_ROWS))];
const CITIES = [withQueryData([ORDERS_BY_CITY], dbWith(CITY_ROWS))];

/** The applied option as a map's plays read it back off the live chart. */
interface MapOptionProbe {
  series?: {
    type?: string;
    map?: string;
    data?: { name?: string; value?: unknown }[];
  }[];
  geo?: { map?: string }[];
  visualMap?: { min?: number; max?: number; dimension?: number }[];
  /** echarts normalises a single tooltip to an array, as it does the others. */
  tooltip?: { formatter?: (params: unknown) => string }[];
}

/** The value each region name painted, off the live option's map series. */
function paintedByRegion(
  option: MapOptionProbe,
): Map<string | undefined, unknown> {
  return new Map(
    (option.series?.[0]?.data ?? []).map((item) => [item.name, item.value]),
  );
}

const meta = {
  title: "Widgets/Charts/Map",
  component: MapWidget,
  args: {
    data: "revenue_by_region",
    geojson: MAP_SOURCE,
    id: "region",
    value: "revenue",
    loader: new FakeMapLoader().load,
  },
} satisfies Meta<MapProps>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One filled region per matched row; the strip spans what they paint. */
export const Choropleth: Story = {
  decorators: REGIONS,
  play: async ({ canvasElement }) => {
    const host = await readyHost(canvasElement);
    expect(host).toHaveAttribute("aria-label", "map of revenue by region");
    const option = await appliedOption<MapOptionProbe>(canvasElement);
    expect(option.series?.[0]?.type).toBe("map");
    expect(option.series?.[0]?.map).toBe(MAP_SOURCE);
    expect(option.visualMap?.[0]?.min).toBe(800);
    expect(option.visualMap?.[0]?.max).toBe(1200);
    const painted = paintedByRegion(option);
    expect(painted.get("West")).toBe(1200);
    expect(Number.isFinite(painted.get("Overseas"))).toBe(false);
  },
};

/** The region tooltip names the shape and its formatted measure. */
export const RegionTooltip: Story = {
  decorators: REGIONS,
  play: async ({ canvasElement }) => {
    const option = await appliedOption<MapOptionProbe>(canvasElement);
    const format = tooltipFormatter({ tooltip: option.tooltip?.[0] });
    expect(format({ name: "West", value: 1200 })).toBe(
      "<b>West</b><br/>revenue: 1,200",
    );
  },
};

/** A dot per row at its coordinate, coloured by the bound measure. */
export const Points: Story = {
  args: {
    data: "orders_by_city",
    id: undefined,
    value: "orders",
    lat: "lat",
    lon: "lon",
  },
  decorators: CITIES,
  play: async ({ canvasElement }) => {
    const host = await readyHost(canvasElement);
    expect(host).toHaveAttribute("aria-label", "map of orders at lat and lon");
    const option = await appliedOption<MapOptionProbe>(canvasElement);
    expect(option.geo?.[0]?.map).toBe(MAP_SOURCE);
    expect(option.series?.[0]?.type).toBe("scatter");
    expect(option.visualMap?.[0]?.dimension).toBe(2);
  },
};

/** No measure bound: every dot is one colour and no strip is drawn. */
export const PointsUncoloured: Story = {
  args: {
    data: "orders_by_city",
    id: undefined,
    value: undefined,
    lat: "lat",
    lon: "lon",
  },
  decorators: CITIES,
  play: async ({ canvasElement }) => {
    const host = await readyHost(canvasElement);
    expect(host).toHaveAttribute("aria-label", "map of points at lat and lon");
    const option = await appliedOption<MapOptionProbe>(canvasElement);
    expect(option.visualMap).toHaveLength(0);
  },
};

/** `legend={false}` hands the strip's room back to the shapes. */
export const WithoutLegend: Story = {
  args: { legend: false },
  decorators: REGIONS,
  play: async ({ canvasElement }) => {
    const option = await appliedOption<MapOptionProbe>(canvasElement);
    expect(option.visualMap).toHaveLength(0);
  },
};

/** `feature` names the GeoJSON property when the file does not use `name`. */
export const CustomFeatureProperty: Story = {
  args: { feature: "NAME", loader: new FakeMapLoader(NAMED_SHAPES).load },
  decorators: REGIONS,
  play: async ({ canvasElement }) => {
    const option = await appliedOption<MapOptionProbe>(canvasElement);
    expect(paintedByRegion(option).get("West")).toBe(1200);
  },
};

/** The strip's ends carry `valueFmt`'s code, as the tooltip does. */
export const ValueFormat: Story = {
  args: { valueFmt: "usd0" },
  decorators: REGIONS,
  play: async ({ canvasElement }) => {
    const option = (await appliedOption(canvasElement)) as {
      visualMap?: { text?: string[] }[];
    };
    expect(option.visualMap?.[0]?.text).toEqual(["$1,200", "$800"]);
  },
};

/** A title and subtitle above the shapes, kept over every face. */
export const Titled: Story = {
  args: { title: "Revenue by region", subtitle: "USD, this quarter" },
  decorators: REGIONS,
  play: async ({ canvasElement }) => {
    await expectHeading(
      within(canvasElement),
      "Revenue by region",
      "USD, this quarter",
    );
    await readyHost(canvasElement);
  },
};

/** `height` sets the host's pixels; the width fills the column. */
export const Height: Story = {
  args: { height: 420 },
  decorators: REGIONS,
  play: async ({ canvasElement }) => {
    await expectHostHeight(canvasElement, 420);
  },
};

/** `renderer="svg"` draws the shapes as SVG — sharp when printed. */
export const SvgRenderer: Story = {
  args: { renderer: "svg" },
  decorators: REGIONS,
  play: async ({ canvasElement }) => {
    await expectSvgHost(canvasElement);
  },
};

/** The same map on the dark surface, from the dark tokens. */
export const DarkMode: Story = {
  decorators: [...REGIONS, withThemeMode("dark")],
  play: async ({ canvasElement }) => {
    await expectDarkTheme(canvasElement);
  },
};

/** A filtered-empty fence keeps the map's height with its "0 rows" face. */
export const NoRows: Story = {
  decorators: [withQueryData([REVENUE_BY_REGION], dbWith([]))],
  play: async ({ canvasElement }) => {
    await expectNoRowsFace(within(canvasElement));
  },
};

/** A document that cannot be read names the file and the reason. */
export const BrokenDocument: Story = {
  args: {
    geojson: "data/broken.geojson",
    loader: new BrokenMapLoader(
      Promise.resolve(),
      "data/broken.geojson",
      "answered HTTP 404",
    ).load,
  },
  decorators: REGIONS,
  play: async ({ canvasElement }) => {
    const alert = await within(canvasElement).findByRole("alert");
    expect(alert.textContent).toBe("data/broken.geojson: answered HTTP 404");
  },
};

/** A tag that binds no layer says what it is missing. */
export const UnboundTag: Story = {
  args: { id: undefined, value: undefined },
  decorators: REGIONS,
  play: async ({ canvasElement }) => {
    const alert = await within(canvasElement).findByRole("alert");
    expect(alert.textContent).toContain("names no layer");
  },
};
