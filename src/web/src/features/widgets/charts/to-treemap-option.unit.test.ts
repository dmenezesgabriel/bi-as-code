import { describe, expect, it } from "vitest";
import type { Row } from "../../data/types";
import { FormatError } from "../value/types";
import { DARK_CHART_TOKENS, LIGHT_CHART_TOKENS } from "./chart-tokens.fixture";
import { ariaDescription } from "./series-chart.fixture";
import { toTreemap } from "./to-treemap";
import { toTreemapOption } from "./to-treemap-option";
import type { TreemapChartProps } from "./types";

/** Two stages under each of two channels — a grouped tree, 2,130 sessions. */
const GROUPED_ROWS: readonly Row[] = [
  { channel: "Direct", stage: "Visit", sessions: 1000 },
  { channel: "Direct", stage: "Purchase", sessions: 640 },
  { channel: "Marketplace", stage: "Visit", sessions: 380 },
  { channel: "Marketplace", stage: "Purchase", sessions: 110 },
];

/** One level, 1,640 sessions across two rectangles. */
const FLAT_ROWS: readonly Row[] = [
  { stage: "Visit", sessions: 1000 },
  { stage: "Purchase", sessions: 640 },
];

const PROPS = {
  data: "session_flow",
  category: "stage",
  value: "sessions",
} as const;

interface TreemapDatum {
  readonly name?: string;
  readonly value?: number;
  readonly itemStyle?: { readonly color?: string };
  readonly children?: readonly TreemapDatum[];
}

interface TreemapSeries {
  readonly type?: string;
  readonly left?: number;
  readonly right?: number;
  readonly top?: number;
  readonly bottom?: number;
  readonly roam?: boolean;
  readonly nodeClick?: boolean;
  readonly breadcrumb?: { readonly show?: boolean };
  readonly label?: {
    readonly show?: boolean;
    readonly color?: string;
    readonly formatter?: (param: unknown) => string;
  };
  readonly upperLabel?: {
    readonly show?: boolean;
    readonly height?: number;
    readonly color?: string;
    readonly backgroundColor?: string;
    readonly formatter?: (param: unknown) => string;
  };
  readonly itemStyle?: {
    readonly gapWidth?: number;
    readonly borderWidth?: number;
    readonly borderColorSaturation?: number;
  };
  readonly emphasis?: { readonly focus?: string };
  readonly data?: readonly TreemapDatum[];
}

interface TreemapOptionProbe {
  readonly series?: readonly TreemapSeries[];
  readonly tooltip?: {
    readonly trigger?: string;
    readonly formatter?: (param: unknown) => string;
  };
  readonly animation?: boolean;
}

function probe(
  props: TreemapChartProps = PROPS,
  rows: readonly Row[] = FLAT_ROWS,
  domain?: readonly Row[],
): TreemapOptionProbe {
  const spec = {
    category: props.category,
    value: props.value,
    group: props.group,
  };
  return toTreemapOption(
    toTreemap(rows, spec),
    props,
    LIGHT_CHART_TOKENS,
    domain === undefined ? undefined : toTreemap(domain, spec),
  ) as TreemapOptionProbe;
}

function treemapSeries(option: TreemapOptionProbe): TreemapSeries {
  const first = option.series?.[0];
  if (!first) throw new Error("treemap series missing");
  return first;
}

function tooltipHtml(option: TreemapOptionProbe, param: unknown): string {
  const formatter = option.tooltip?.formatter;
  if (!formatter) throw new Error("tooltip formatter missing");
  return formatter(param);
}

describe("toTreemapOption", () => {
  it("draws a static overview: no zoom on click and no breadcrumb", () => {
    const series = treemapSeries(probe());

    expect(series.type).toBe("treemap");
    expect(series.left).toBe(0);
    expect(series.right).toBe(0);
    expect(series.top).toBe(0);
    expect(series.bottom).toBe(0);
    expect(series.roam).toBe(false);
    expect(series.nodeClick).toBe(false);
    expect(series.breadcrumb).toEqual({ show: false });
  });

  it("keeps the query's rectangles and their order when no group is bound", () => {
    const series = treemapSeries(probe());

    expect(series.data).toEqual([
      {
        name: "Visit",
        value: 1000,
        itemStyle: { color: LIGHT_CHART_TOKENS.series[0] },
      },
      {
        name: "Purchase",
        value: 640,
        itemStyle: { color: LIGHT_CHART_TOKENS.series[1] },
      },
    ]);
    expect(series.upperLabel).toBeUndefined();
  });

  it("bands a grouped tree under its parent and gaps the rectangles", () => {
    const series = treemapSeries(
      probe({ ...PROPS, group: "channel" }, GROUPED_ROWS),
    );

    expect(series.upperLabel).toMatchObject({
      show: true,
      height: 22,
      color: LIGHT_CHART_TOKENS.foreground,
      backgroundColor: LIGHT_CHART_TOKENS.border,
    });
    expect(series.itemStyle).toEqual({
      gapWidth: 2,
      borderWidth: 2,
      borderColorSaturation: 0.5,
    });
    expect(series.data).toEqual([
      {
        name: "Direct",
        value: 1640,
        itemStyle: { color: LIGHT_CHART_TOKENS.border },
        children: [
          {
            name: "Visit",
            value: 1000,
            itemStyle: { color: LIGHT_CHART_TOKENS.series[0] },
          },
          {
            name: "Purchase",
            value: 640,
            itemStyle: { color: LIGHT_CHART_TOKENS.series[1] },
          },
        ],
      },
      {
        name: "Marketplace",
        value: 490,
        itemStyle: { color: LIGHT_CHART_TOKENS.border },
        children: [
          {
            name: "Visit",
            value: 380,
            itemStyle: { color: LIGHT_CHART_TOKENS.series[0] },
          },
          {
            name: "Purchase",
            value: 110,
            itemStyle: { color: LIGHT_CHART_TOKENS.series[1] },
          },
        ],
      },
    ]);
  });

  it("draws a flat level without a parent border", () => {
    expect(treemapSeries(probe()).itemStyle).toEqual({
      gapWidth: 2,
      borderWidth: 0,
      borderColorSaturation: 0.5,
    });
  });

  it("paints one colour per name, so a repeated stage reads the same", () => {
    const rows: readonly Row[] = [
      { channel: "Direct", stage: "Visit", sessions: 1000 },
      { channel: "Direct", stage: "Purchase", sessions: 640 },
      { channel: "Marketplace", stage: "Visit", sessions: 380 },
    ];
    const flat = treemapSeries(probe(PROPS, rows));

    expect(flat.data?.map((leaf) => leaf.itemStyle?.color)).toEqual([
      LIGHT_CHART_TOKENS.series[0],
      LIGHT_CHART_TOKENS.series[1],
      LIGHT_CHART_TOKENS.series[0],
    ]);
  });

  it("keeps a rectangle's colour when a filter leaves only it", () => {
    const narrowed = treemapSeries(
      probe(PROPS, [{ stage: "Purchase", sessions: 640 }], FLAT_ROWS),
    );

    expect(narrowed.data?.[0]?.itemStyle).toEqual({
      color: LIGHT_CHART_TOKENS.series[1],
    });
  });

  it("names a rectangle and, under labels, adds its formatted measure", () => {
    const plain = treemapSeries(probe());
    expect(plain.label).toMatchObject({
      show: true,
      color: LIGHT_CHART_TOKENS.labelInside,
    });
    expect(plain.label?.formatter?.({ name: "Visit", value: 1000 })).toBe(
      "Visit",
    );

    const labelled = treemapSeries(
      probe({ ...PROPS, labels: true, valueFmt: "num0" }),
    );
    expect(labelled.label?.formatter?.({ name: "Visit", value: 1000 })).toBe(
      "Visit\n1,000",
    );
  });

  it("names a parent band with the group's name", () => {
    const series = treemapSeries(
      probe({ ...PROPS, group: "channel" }, GROUPED_ROWS),
    );

    expect(series.upperLabel?.formatter?.({ name: "Direct" })).toBe("Direct");
  });

  it("paints a rectangle named in seriesColors and gives the rest the palette", () => {
    const flat = treemapSeries(
      probe({ ...PROPS, seriesColors: { Visit: "#d55e00" } }),
    );
    expect(flat.data?.[0]?.itemStyle).toEqual({ color: "#d55e00" });
    expect(flat.data?.[1]?.itemStyle).toEqual({
      color: LIGHT_CHART_TOKENS.series[1],
    });

    // A band is chrome and keeps the border tone; the author's colour lands
    // on the rectangle it names, whatever level that is.
    const grouped = treemapSeries(
      probe(
        { ...PROPS, group: "channel", seriesColors: { Purchase: "#d55e00" } },
        GROUPED_ROWS,
      ),
    );
    expect(grouped.data?.[0]?.itemStyle).toEqual({
      color: LIGHT_CHART_TOKENS.border,
    });
    expect(grouped.data?.[0]?.children?.[1]?.itemStyle).toEqual({
      color: "#d55e00",
    });
  });

  it("tooltips a rectangle with its measure and its share of the whole", () => {
    const option = probe();
    expect(option.tooltip?.trigger).toBe("item");

    expect(tooltipHtml(option, { name: "Visit", value: 1000 })).toBe(
      "Visit<br/>sessions: 1,000 (61.0%)",
    );
  });

  it("reads a parent band's tooltip against the same page total", () => {
    const option = probe({ ...PROPS, group: "channel" }, GROUPED_ROWS);

    expect(tooltipHtml(option, { name: "Direct", value: 1640 })).toBe(
      "Direct<br/>sessions: 1,640 (77.0%)",
    );
  });

  it("escapes a rectangle name, which is data", () => {
    const option = probe();

    expect(tooltipHtml(option, { name: "<b>Visit</b>", value: 10 })).toBe(
      "&lt;b&gt;Visit&lt;/b&gt;<br/>sessions: 10.0 (0.6%)",
    );
  });

  it("validates valueFmt against the measure before painting", () => {
    expect(() => probe({ ...PROPS, valueFmt: "bogus" })).toThrow(FormatError);
    expect(() =>
      probe({ ...PROPS, group: "channel", valueFmt: "bogus" }, GROUPED_ROWS),
    ).toThrow(FormatError);
  });

  it("builds an option from an empty model instead of failing", () => {
    const series = treemapSeries(probe(PROPS, []));

    expect(series.data).toEqual([]);
    expect(series.upperLabel).toBeUndefined();
  });

  it("describes the measure, the category and the optional parent", () => {
    expect(ariaDescription(probe())).toBe("treemap chart of sessions by stage");
    expect(
      ariaDescription(probe({ ...PROPS, group: "channel" }, GROUPED_ROWS)),
    ).toBe("treemap chart of sessions by stage, grouped by channel");
  });

  it("paints without animation, as every chart option does", () => {
    expect(probe().animation).toBe(false);
  });

  it("gives every rectangle its own palette fill, so no label sits on a derived shade", () => {
    for (const tokens of [LIGHT_CHART_TOKENS, DARK_CHART_TOKENS]) {
      const option = toTreemapOption(
        toTreemap(GROUPED_ROWS, { ...PROPS, group: "channel" }),
        { ...PROPS, group: "channel" },
        tokens,
      ) as TreemapOptionProbe;
      const series = treemapSeries(option);
      const bands = series.data ?? [];

      // A band is chrome: the border tone behind the body foreground.
      expect(series.upperLabel?.color).toBe(tokens.foreground);
      expect(series.upperLabel?.backgroundColor).toBe(tokens.border);
      for (const band of bands) {
        expect(band.itemStyle?.color).toBe(tokens.border);
      }

      // Every rectangle carries the palette's own colour — one the theme's
      // contrast floor is measured against — never a shade the engine
      // derives between two colours.
      const leaves = bands.flatMap((band) => band.children ?? []);
      expect(leaves).toHaveLength(GROUPED_ROWS.length);
      expect(leaves.map((leaf) => leaf.itemStyle?.color)).toEqual([
        tokens.series[0],
        tokens.series[1],
        tokens.series[0],
        tokens.series[1],
      ]);
    }
  });
});
