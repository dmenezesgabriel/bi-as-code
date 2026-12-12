import { describe, expect, it } from "vitest";
import { FormatError } from "../value/types";
import { LIGHT_CHART_TOKENS } from "./chart-tokens.fixture";
import { LABEL_FONT_SIZE, LABEL_GAP_PX } from "./waterfall-layout";
import { toWaterfallOption } from "./to-waterfall-option";
import { describeChart } from "./to-option";
import type {
  ChartTokens,
  WaterfallChartProps,
  WaterfallModel,
  WaterfallStep,
} from "./types";

const PROPS = {
  data: "revenue_bridge",
  x: "stage",
  y: "amount",
} as const;

const step = (
  x: string,
  kind: WaterfallStep["kind"],
  value: number,
  start: number,
  end: number,
  isComputedTotal = false,
): WaterfallStep => ({ x, kind, value, start, end, isComputedTotal });

/** An opening total, a rise, a fall and the chart's own closing total. */
const BRIDGE: WaterfallModel = {
  steps: [
    step("Opening", "total", 1_000, 0, 1_000),
    step("New", "increase", 300, 1_000, 1_300),
    step("Churn", "decrease", -200, 1_300, 1_100),
    step("Closing", "total", 1_100, 0, 1_100, true),
  ],
};

interface RenderApi {
  coord(value: readonly unknown[]): readonly [number, number];
  size(value: readonly unknown[]): readonly [number, number];
}

interface RenderNode {
  readonly type: string;
  readonly silent?: boolean;
  readonly shape?: Readonly<Record<string, number>>;
  readonly style?: Readonly<Record<string, unknown>>;
}

type RenderItem = (
  params: { readonly dataIndex: number },
  api: RenderApi,
) => { readonly type: string; readonly children: RenderNode[] } | undefined;

interface AxisProbe {
  readonly type?: string;
  readonly data?: readonly unknown[];
  readonly min?: number;
  readonly scale?: boolean;
  readonly axisLabel?: {
    readonly formatter?: (value: unknown) => string;
    readonly interval?: number | string;
  };
}

interface SeriesProbe {
  readonly type?: string;
  readonly clip?: boolean;
  readonly encode?: { readonly x?: number; readonly y?: readonly number[] };
  readonly data?: readonly unknown[][];
  readonly renderItem?: RenderItem;
}

interface WaterfallOptionProbe {
  readonly grid?: { readonly top?: number; readonly right?: number };
  readonly xAxis?: AxisProbe;
  readonly yAxis?: AxisProbe;
  readonly series?: readonly SeriesProbe[];
  readonly tooltip?: {
    readonly trigger?: string;
    readonly axisPointer?: { readonly type?: string };
    readonly formatter?: (params: unknown) => string;
  };
  readonly aria?: {
    readonly enabled?: boolean;
    readonly label?: { readonly description?: string };
  };
}

const SLOT_PX = 100;
const PLOT_PX = 200;
/** The tallest end in `BRIDGE` — the fake axis' ceiling in data units. */
const PLOT_MAX = 1_300;

/**
 * A category axis with a 100 px slot and a linear value axis 0..1300 over
 * 200 px: enough of the engine's coordinate system for the renderer's
 * geometry to be asserted without a canvas.
 */
function fakeApi(slot = SLOT_PX, max = PLOT_MAX): RenderApi {
  const indexOf = (x: unknown): number =>
    BRIDGE.steps.findIndex((entry) => entry.x === x);
  return {
    coord: ([x, y]) => [
      slot / 2 + indexOf(x) * slot,
      PLOT_PX - (Number(y) / max) * PLOT_PX,
    ],
    size: () => [slot, 0],
  };
}

function probe(
  props: WaterfallChartProps = PROPS,
  model: WaterfallModel = BRIDGE,
  tokens: ChartTokens = LIGHT_CHART_TOKENS,
): WaterfallOptionProbe {
  return toWaterfallOption(model, props, tokens) as WaterfallOptionProbe;
}

function seriesAt(option: WaterfallOptionProbe, index: number): SeriesProbe {
  const series = option.series?.[index];
  if (series === undefined) throw new Error(`series ${index} missing`);
  return series;
}

function renderItem(option: WaterfallOptionProbe): RenderItem {
  const render = seriesAt(option, 0).renderItem;
  if (render === undefined) throw new Error("renderItem missing");
  return render;
}

function childrenAt(
  option: WaterfallOptionProbe,
  dataIndex: number,
  api: RenderApi = fakeApi(),
): readonly RenderNode[] {
  const group = renderItem(option)({ dataIndex }, api);
  if (group === undefined) throw new Error(`no group at ${dataIndex}`);
  return group.children;
}

function nodesOfType(
  option: WaterfallOptionProbe,
  type: string,
  api: RenderApi = fakeApi(),
): readonly RenderNode[] {
  return BRIDGE.steps.flatMap((_, index) =>
    childrenAt(option, index, api).filter((node) => node.type === type),
  );
}

function tooltip(option: WaterfallOptionProbe): (params: unknown) => string {
  const formatter = option.tooltip?.formatter;
  if (formatter === undefined) throw new Error("tooltip formatter missing");
  return formatter;
}

function tickFormatter(axis: AxisProbe): (value: unknown) => string {
  const formatter = axis.axisLabel?.formatter;
  if (formatter === undefined) throw new Error("axis formatter missing");
  return formatter;
}

/** One increase that falls back to the axis floor, and the chart's total. */
const FALLING: WaterfallModel = {
  steps: [
    step("Up", "increase", 100, 0, 100),
    step("Down", "decrease", -100, 100, 0),
  ],
};

describe("toWaterfallOption series", () => {
  it("draws one custom series with one [x, start, end] datum per step", () => {
    const series = seriesAt(probe(), 0);

    expect(series.type).toBe("custom");
    // Labels and bars may paint past the plot edge; the floor and grid top
    // reserve their room, so the engine must not clip them.
    expect(series.clip).toBe(false);
    expect(series.encode).toEqual({ x: 0, y: [1, 2] });
    expect(series.data).toEqual([
      ["Opening", 0, 1_000],
      ["New", 1_000, 1_300],
      ["Churn", 1_300, 1_100],
      ["Closing", 0, 1_100],
    ]);
  });

  it("draws no datum for an empty model, and no bar to render", () => {
    const option = probe(PROPS, { steps: [] });

    expect(seriesAt(option, 0).data).toEqual([]);
    expect(renderItem(option)({ dataIndex: 0 }, fakeApi())).toBeUndefined();
  });
});

describe("toWaterfallOption axes", () => {
  it("draws a category x axis over the step labels", () => {
    const xAxis = probe().xAxis;

    expect(xAxis?.type).toBe("category");
    expect(xAxis?.data).toEqual(["Opening", "New", "Churn", "Closing"]);
  });

  it("asks for every category name, so the fit can wrap or turn them", () => {
    expect(probe().xAxis?.axisLabel?.interval).toBe(0);
  });

  it("draws a time x axis when the steps arrive as Date cells", () => {
    const model: WaterfallModel = {
      steps: [
        {
          x: new Date(Date.UTC(2026, 0, 5)),
          kind: "total",
          value: 10,
          start: 0,
          end: 10,
          isComputedTotal: false,
        },
      ],
    };

    expect(probe(PROPS, model).xAxis?.type).toBe("time");
  });

  it("formats the value axis' ticks with yFmt", () => {
    const formatted = tickFormatter(
      probe({ ...PROPS, yFmt: "usd0" }).yAxis ?? {},
    );

    expect(formatted(1_300)).toBe("$1,300");
  });

  it("keeps the plot unscaled so the total bars sit on the zero baseline", () => {
    expect(probe().yAxis?.scale).toBeUndefined();
  });

  it("reserves no right gutter, because a waterfall reads one axis", () => {
    expect(probe().grid?.right).toBe(16);
  });
});

describe("toWaterfallOption label room", () => {
  it("reserves the top of the grid for a label above the tallest bar", () => {
    expect(probe().grid?.top).toBe(8 + LABEL_FONT_SIZE + LABEL_GAP_PX);
  });

  it("keeps the default grid top when labels are off", () => {
    expect(probe({ ...PROPS, labels: false }).grid?.top).toBe(8);
  });

  it("lowers the axis floor when a bar's below label would reach the axis", () => {
    const floor = probe(PROPS, FALLING).yAxis?.min;

    expect(floor).toBeLessThan(0);
    expect(Number.isFinite(floor)).toBe(true);
  });

  it("leaves the axis alone when every label sits above its bar", () => {
    const rising: WaterfallModel = {
      steps: [step("Up", "increase", 100, 0, 100)],
    };

    expect(probe(PROPS, rising).yAxis?.min).toBeUndefined();
  });

  it("reserves less room on a taller chart, where a pixel is fewer units", () => {
    const short = probe({ ...PROPS, height: 300 }, FALLING).yAxis?.min;
    const tall = probe({ ...PROPS, height: 700 }, FALLING).yAxis?.min;

    expect(Math.abs(short ?? 0)).toBeGreaterThan(Math.abs(tall ?? 0));
  });

  it("leaves the axis alone when the labels are off", () => {
    expect(
      probe({ ...PROPS, labels: false }, FALLING).yAxis?.min,
    ).toBeUndefined();
  });
});

describe("toWaterfallOption tooltip", () => {
  it("names a rise, its change and the running total", () => {
    expect(tooltip(probe())([{ dataIndex: 1 }])).toBe(
      "New<br/>Increase: +300<br/>Running total: 1,300",
    );
  });

  it("names a fall, its change and the running total", () => {
    expect(tooltip(probe())([{ dataIndex: 2 }])).toBe(
      "Churn<br/>Decrease: -200<br/>Running total: 1,100",
    );
  });

  it("names a total and its absolute value", () => {
    expect(tooltip(probe())([{ dataIndex: 0 }])).toBe(
      "Opening<br/>Total: 1,000",
    );
  });

  it("marks the closing total the chart computed itself", () => {
    expect(tooltip(probe())([{ dataIndex: 3 }])).toBe(
      "Closing<br/>Total (computed): 1,100",
    );
  });

  it("formats the tooltip's numbers with yFmt", () => {
    const formatter = tooltip(probe({ ...PROPS, yFmt: "usd0" }));

    expect(formatter([{ dataIndex: 1 }])).toBe(
      "New<br/>Increase: +$300<br/>Running total: $1,300",
    );
  });

  it("escapes markup in the step's label", () => {
    const model: WaterfallModel = {
      steps: [step("<b>stage</b>", "total", 10, 0, 10)],
    };

    expect(tooltip(probe(PROPS, model))([{ dataIndex: 0 }])).toContain(
      "&lt;b&gt;stage&lt;/b&gt;",
    );
  });

  it("renders nothing for a stale hover", () => {
    expect(tooltip(probe())([{ dataIndex: 99 }])).toBe("");
  });

  it("uses an axis tooltip with a shadow pointer", () => {
    expect(probe().tooltip).toMatchObject({
      trigger: "axis",
      axisPointer: { type: "shadow" },
    });
  });
});

describe("toWaterfallOption drawing", () => {
  it("draws one rect per step between its running totals", () => {
    const opening = childrenAt(probe(), 0).filter((n) => n.type === "rect")[0];
    // Slot centres at 50/150/250/350; the bar takes 68% of the 100 px slot,
    // capped at the bar family's 60 px.
    expect(opening?.shape?.x).toBeCloseTo(20);
    expect(opening?.shape?.width).toBeCloseTo(60);
    expect(opening?.shape?.y).toBeCloseTo(46.15);
    expect(opening?.shape?.height).toBeCloseTo(153.85);
    expect(opening?.style?.fill).toBe(LIGHT_CHART_TOKENS.series[0]);
  });

  it("paints a rise with the positive token and a fall with the negative", () => {
    const rise = childrenAt(probe(), 1).filter((n) => n.type === "rect")[0];
    const fall = childrenAt(probe(), 2).filter((n) => n.type === "rect")[0];

    expect(rise?.style?.fill).toBe(LIGHT_CHART_TOKENS.positive);
    expect(fall?.style?.fill).toBe(LIGHT_CHART_TOKENS.negative);
  });

  it("paints the kinds through seriesColors when the author names them", () => {
    const option = probe({
      ...PROPS,
      seriesColors: { Increase: "#111111", Decrease: "#222222" },
    });
    const rise = childrenAt(option, 1).filter((n) => n.type === "rect")[0];
    const fall = childrenAt(option, 2).filter((n) => n.type === "rect")[0];

    expect(rise?.style?.fill).toBe("#111111");
    expect(fall?.style?.fill).toBe("#222222");
  });

  it("draws a zero change as a hairline at its running-total level", () => {
    const flat: WaterfallModel = {
      steps: [step("Flat", "increase", 0, 500, 500)],
    };
    const bar = childrenAt(probe(PROPS, flat), 0, fakeApi(SLOT_PX, 500)).filter(
      (n) => n.type === "rect",
    )[0];

    expect(bar?.shape?.height).toBe(1);
  });

  it("joins each bar's end to the next bar with a faint connector", () => {
    const connectors = nodesOfType(probe(), "line");

    expect(connectors).toHaveLength(BRIDGE.steps.length - 1);
    // Slot 50's bar ends at x=80 and slot 150's starts at x=120, both at the
    // running total the first bar reached.
    expect(connectors[0]?.shape).toMatchObject({
      x1: expect.closeTo(80),
      x2: expect.closeTo(120),
      y1: expect.closeTo(46.15),
      y2: expect.closeTo(46.15),
    });
    expect(connectors[0]?.style).toMatchObject({
      stroke: LIGHT_CHART_TOKENS.mutedForeground,
      lineWidth: 0.75,
      opacity: 0.5,
    });
    expect(connectors[0]?.silent).toBe(true);
  });

  it("draws no connector when connectors are off", () => {
    expect(
      nodesOfType(probe({ ...PROPS, connectors: false }), "line"),
    ).toHaveLength(0);
  });

  it("labels every bar at its free end, signed for a rise", () => {
    const labels = nodesOfType(probe(), "text");

    expect(labels).toHaveLength(BRIDGE.steps.length);
    expect(labels[1]?.style).toMatchObject({
      text: "+300",
      y: expect.closeTo(-LABEL_GAP_PX),
      verticalAlign: "bottom",
      align: "center",
      fill: LIGHT_CHART_TOKENS.foreground,
      fontSize: LABEL_FONT_SIZE,
    });
    // A fall's label sits under the bar's low end.
    expect(labels[2]?.style).toMatchObject({
      text: "-200",
      verticalAlign: "top",
    });
    expect(labels[0]?.style?.text).toBe("1,000");
  });

  it("keeps the labels that fit their own slot and drops the ones that do not", () => {
    const texts = nodesOfType(probe(), "text", fakeApi(34)).map(
      (node) => node.style?.text,
    );

    // "+300" and "-200" fit a 34 px slot; the totals' "1,000"/"1,100" do not.
    expect(texts).toEqual(["+300", "-200"]);
  });

  it("draws no label when labels are off", () => {
    expect(
      nodesOfType(probe({ ...PROPS, labels: false }), "text"),
    ).toHaveLength(0);
  });
});

describe("toWaterfallOption formats and aria", () => {
  it("throws FormatError for a bogus yFmt before any row exists", () => {
    expect(() =>
      probe({ ...PROPS, yFmt: "bogus" }, { steps: [] }),
    ).toThrowError(FormatError);
  });

  it("throws FormatError for a bogus xFmt against a real x cell", () => {
    expect(() => probe({ ...PROPS, xFmt: "bogus" })).toThrowError(FormatError);
  });

  it("describes the chart for aria", () => {
    expect(probe().aria).toEqual({
      enabled: true,
      label: { description: describeChart("waterfall", PROPS) },
    });
    expect(probe().aria?.label?.description).toBe(
      "waterfall chart of amount by stage",
    );
  });
});
