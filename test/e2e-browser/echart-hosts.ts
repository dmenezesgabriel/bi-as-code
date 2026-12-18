import type { Locator, Page } from "@playwright/test";
import {
  collectConsoleErrors,
  expect,
  instrumentWorkerPosts,
  workerPosts,
} from "./dev-server.fixture.js";

/**
 * The option shape a test reads back off the live echarts instance — the
 * host element carries `echartsInstance` so browser assertions can inspect
 * what `setOption` actually applied, same as the web-unit suite.
 */
export interface AppliedOption {
  /** The series palette, theme-merged: series `i` takes `color[i]`. */
  color?: string[];
  series: {
    name?: string;
    type?: string;
    stack?: string;
    /** A pie's `[innerRadius, outerRadius]`; the hole is the first member. */
    radius?: unknown;
    /** A funnel's stage order — `"none"` keeps the fence's `order by`. */
    sort?: string;
    areaStyle?: unknown;
    label?: { show?: boolean; color?: string };
    /** A treemap's parent band name, painted above its rectangles. */
    upperLabel?: { show?: boolean; height?: number };
    /** A treemap's zoom-on-drag; off, so a report page never drifts. */
    roam?: unknown;
    /** A sankey's layout passes; 0 keeps the query's node order. */
    layoutIterations?: number;
    edgeLabel?: { show?: boolean };
    lineStyle?: { color?: string };
    data?: unknown[];
    /** A treemap band's own rectangles. */
    children?: unknown[];
    /** A sankey's flows, one per query row. */
    links?: unknown[];
    symbolSize?: unknown;
    barCategoryGap?: unknown;
    /** A polar bar's frame; `"polar"` draws it on the angle ring. */
    coordinateSystem?: string;
    /** The colour a series owns, keyed by the name it draws. */
    itemStyle?: {
      color?: string;
      /** A candlestick's down body; `color` is the up body. */
      color0?: string;
      borderColor?: string;
      borderColor0?: string;
    };
    /** Which value axis the series reads; a volume band sits on axis 1. */
    yAxisIndex?: number;
    /** A custom series' off-grid drawing: a label above a bar must not clip. */
    clip?: boolean;
  }[];
  xAxis: { type?: string; name?: string; data?: unknown[] }[];
  yAxis: {
    max?: number;
    min?: number;
    name?: string;
    data?: unknown[];
    /** `"right"` on the second value axis; absent draws the left one. */
    position?: string;
    /** A scaled axis fills the grid instead of anchoring at zero. */
    scale?: boolean;
    axisLabel?: { show?: boolean };
    splitLine?: { show?: boolean };
  }[];
  legend: { selected?: Record<string, boolean> }[];
  /** A radar's grid: one indicator per axis, all sharing one maximum. */
  radar?: { indicator?: { name?: string; max?: number }[] }[];
  /** A polar chart's angle axis; a category axis carries the angle names. */
  angleAxis?: { type?: string; data?: unknown[] }[];
  visualMap?: {
    min?: number;
    max?: number;
    /** The strip’s formatted ends, highest first. */
    text?: unknown[];
    inRange?: { color?: string[] };
  }[];
  /** A calendar heatmap's grids, one per year; `range` is the year drawn. */
  calendar?: { range?: string; top?: number; cellSize?: unknown }[];
  /** The theme's text default, which every chart text inherits. */
  textStyle?: { fontFamily?: string };
}

/** A viewport-space point, ready for `page.mouse`. */
export interface PagePoint {
  x: number;
  y: number;
}

/**
 * The page-space point at data coordinate `[x, y]` on chart host
 * `hostIndex` — `convertToPixel` maps it into the host's own pixels, then
 * the host's bounding rect lifts them to viewport space.
 */
export async function chartPoint(
  page: Page,
  hostIndex: number,
  value: [number, number],
  finder: Record<string, number> = { xAxisIndex: 0, yAxisIndex: 0 },
): Promise<PagePoint> {
  return page.evaluate(
    ([hi, v, f]) => {
      const host = document.querySelectorAll<HTMLElement>(
        "[data-echarts-theme]",
      )[hi];
      if (!host) throw new Error(`chart host ${hi} not in the document`);
      const chart = (
        host as unknown as {
          echartsInstance?: {
            convertToPixel(finder: unknown, value: unknown[]): number[];
          };
        }
      ).echartsInstance;
      if (!chart) throw new Error(`chart host ${hi} has no echartsInstance`);
      const [x, y] = chart.convertToPixel(f, v);
      if (x === undefined || y === undefined)
        throw new Error(`convertToPixel returned no point for ${String(v)}`);
      const rect = host.getBoundingClientRect();
      return { x: rect.left + x, y: rect.top + y };
    },
    [hostIndex, value, finder] as const,
  );
}

/**
 * A histogram series' count per bin, in bin order — each bar is drawn as
 * an `[x, count]` point on the value axis.
 */
export function binCounts(series: AppliedOption["series"][number]): number[] {
  return (series.data ?? []).map((point) => Number((point as unknown[])[1]));
}

/**
 * The page-space point at bin `bin`'s centre on histogram host `hostIndex`,
 * `count` up the frequency axis — what a pointer aims at to grab a bin.
 */
export async function binPoint(
  page: Page,
  hostIndex: number,
  bin: number,
  count: number,
): Promise<PagePoint> {
  const point = (await optionAt(page, hostIndex)).series[0]?.data?.[bin];
  const centre = Number((point as unknown[] | undefined)?.[0]);
  if (!Number.isFinite(centre))
    throw new Error(`histogram host ${hostIndex} has no bin ${bin}`);
  return chartPoint(page, hostIndex, [centre, count]);
}

/**
 * Chart hosts in document order — on weekly-review that's the Regional
 * split's <BarChart>, the Order mix <ScatterChart>, the Order size
 * <Histogram>, then the Trend lines' <LineChart>/<AreaChart>/<Heatmap>.
 * `data-echarts-theme` marks the host immediately; `data-echarts-ready`
 * lands on the first finished paint, so readiness waits on the latter.
 */
export function chartHosts(page: Page): Locator {
  return page.locator("[data-echarts-theme]");
}

export function readyCharts(page: Page): Locator {
  return page.locator("[data-echarts-ready]");
}

export function optionAt(page: Page, index: number): Promise<AppliedOption> {
  return page.evaluate((i) => {
    const host = document.querySelectorAll<HTMLElement>("[data-echarts-theme]")[
      i
    ];
    const chart = (
      host as unknown as { echartsInstance?: { getOption(): unknown } }
    ).echartsInstance;
    if (!chart) throw new Error(`chart host ${i} has no echartsInstance`);
    return chart.getOption() as AppliedOption;
  }, index);
}

/**
 * The applied option of chart host `index`, or `null` while the host has no
 * instance yet. A chart that unmounts for an error state and remounts when
 * the query recovers spends a render between the two, so a poll waiting for
 * the restored option must read "not ready" there instead of throwing.
 *
 * @example
 * await expect.poll(() => optionAtOrNull(page, 0)).not.toBeNull();
 */
export function optionAtOrNull(
  page: Page,
  index: number,
): Promise<AppliedOption | null> {
  return page.evaluate((i) => {
    const host = document.querySelectorAll<HTMLElement>("[data-echarts-theme]")[
      i
    ];
    const chart = (
      host as unknown as { echartsInstance?: { getOption(): unknown } }
    ).echartsInstance;
    return chart ? (chart.getOption() as AppliedOption) : null;
  }, index);
}

/**
 * Pops the tooltip on datum `dataIndex` (the first by default) of a chart without hunting for its pixels —
 * `dispatchAction` runs the real formatter and renders the tooltip div,
 * where a blind `hover()` on an item-trigger chart lands between points.
 */
export function showTipAt(
  page: Page,
  hostIndex: number,
  dataIndex = 0,
): Promise<void> {
  return page.evaluate(
    ([i, d]) => {
      const host = document.querySelectorAll<HTMLElement>(
        "[data-echarts-theme]",
      )[i];
      const chart = (
        host as unknown as {
          echartsInstance?: {
            dispatchAction(action: {
              type: string;
              seriesIndex: number;
              dataIndex: number;
            }): void;
          };
        }
      ).echartsInstance;
      if (!chart) throw new Error(`chart host ${i} has no echartsInstance`);
      chart.dispatchAction({ type: "showTip", seriesIndex: 0, dataIndex: d });
    },
    [hostIndex, dataIndex] as const,
  );
}

/** The live-instance surface the label readers below reach through. */
interface LabelledChart {
  getOption(): Record<
    string,
    {
      data?: unknown[];
      axisLabel?: { formatter?: (value: number, index: number) => string };
      label?: { formatter?: (params: { value: unknown }) => string };
    }[]
  >;
  getModel(): {
    getComponent(
      axis: string,
      index: number,
    ): {
      axis: {
        scale: { getTicks(): { value: number }[] };
        getViewLabels(): { formattedLabel: string }[];
      };
    };
  };
}

/**
 * The `name` of every datum a series draws, in option order — a pie's slice
 * names, a funnel's stages, a cartesian series' points.
 *
 * @example
 * seriesNames((await optionAt(page, 2)).series[0]); // ["Direct", "Marketplace"]
 */
export function seriesNames(
  series: AppliedOption["series"][number] | undefined,
): unknown[] {
  return (series?.data ?? []).map(
    (item) => (item as { name?: unknown } | null)?.name,
  );
}

/** One candle as drawn, its legs named rather than left positional. */
export interface DrawnCandle {
  x: unknown;
  open: number;
  close: number;
  low: number;
  high: number;
}

/**
 * The candles a candlestick series draws, read through echarts' own
 * `[x, open, close, low, high]` tuple order. This is the only place that
 * order is spelled, so a spec asserts the legs' values — a swapped body
 * fails on `open`/`close`, not on a shape every order satisfies.
 *
 * @example
 * drawnCandles((await optionAt(page, 0)).series[0])[0]
 * // { x: 2026-01-05, open: 96.2, close: 98.8, low: 95.1, high: 99.4 }
 */
export function drawnCandles(
  series: AppliedOption["series"][number] | undefined,
): DrawnCandle[] {
  return (series?.data ?? []).map((item) => {
    const tuple = item as readonly unknown[];
    return {
      x: tuple[0],
      open: Number(tuple[1]),
      close: Number(tuple[2]),
      low: Number(tuple[3]),
      high: Number(tuple[4]),
    };
  });
}

/**
 * The fill each drawn datum carries, keyed by its name — what a reader
 * compares across two charts to see one category in one colour. A treemap
 * band carries its children instead, so its rectangles are read with
 * `bandFills`.
 *
 * @example
 * fillsByName((await optionAt(page, 2)).series[0]); // Map { "Direct" => "#0072b2" }
 */
export function fillsByName(
  series: AppliedOption["series"][number] | undefined,
): Map<string, string> {
  const fills = new Map<string, string>();
  for (const item of series?.data ?? []) {
    const datum = item as {
      name?: unknown;
      itemStyle?: { color?: unknown };
    } | null;
    const name = datum?.name;
    const color = datum?.itemStyle?.color;
    if (typeof name === "string" && typeof color === "string") {
      fills.set(name, color);
    }
  }
  return fills;
}

/**
 * The fill each series carries, keyed by its name — a polar bar paints its
 * name at the series level, where a radar polygon paints each datum and is
 * read with `fillsByName`.
 *
 * @example
 * seriesFills((await optionAt(page, 7)).series); // Map { "Direct" => "#0072b2" }
 */
export function seriesFills(
  series: AppliedOption["series"],
): Map<string, string> {
  const fills = new Map<string, string>();
  for (const entry of series) {
    const color = entry.itemStyle?.color;
    if (entry.name !== undefined && color !== undefined) {
      fills.set(entry.name, color);
    }
  }
  return fills;
}

/** A treemap's rectangle fills, band children by name. */
export function bandFills(
  series: AppliedOption["series"][number] | undefined,
): Map<string, string> {
  return fillsByName({
    data: (series?.data ?? []).flatMap(
      (band) => (band as { children?: unknown[] }).children ?? [],
    ),
  });
}

/**
 * The labels an axis shows on chart host `hostIndex`, in tick order. By
 * default they are the ticks the live scale settled on, run through the
 * applied `axisLabel.formatter`; `painted` reads the view labels the axis
 * actually keeps after thinning, which is what a reader sees. The canvas
 * renderer leaves no DOM text to read either from. `axisIndex` reads a
 * chart's second value axis.
 *
 * @example
 * await axisLabels(page, 2, "yAxis");                      // the left axis
 * await axisLabels(page, 2, "yAxis", { axisIndex: 1 });    // the right axis
 * await axisLabels(page, 0, "xAxis", { painted: true });   // ["Jan 5", "6"]
 */
export function axisLabels(
  page: Page,
  hostIndex: number,
  axis: "xAxis" | "yAxis",
  options: { readonly axisIndex?: number; readonly painted?: boolean } = {},
): Promise<string[]> {
  const axisIndex = options.axisIndex ?? 0;
  const painted = options.painted ?? false;
  return page.evaluate(
    ([hi, name, ai, view]) => {
      const host = document.querySelectorAll<HTMLElement>(
        "[data-echarts-theme]",
      )[hi];
      const chart = (host as unknown as { echartsInstance?: LabelledChart })
        .echartsInstance;
      if (!chart) throw new Error(`chart host ${hi} has no echartsInstance`);
      const component = chart.getModel().getComponent(name, ai);
      if (view) {
        return component.axis
          .getViewLabels()
          .map((label) => label.formattedLabel);
      }
      const formatter = chart.getOption()[name]?.[ai]?.axisLabel?.formatter;
      if (!formatter)
        throw new Error(`chart host ${hi} ${name}[${ai}] has no formatter`);
      return component.axis.scale
        .getTicks()
        .map((tick, index) => formatter(tick.value, index));
    },
    [hostIndex, axis, axisIndex, painted] as const,
  );
}

/** One painted canvas string and its box, in the chart host's pixels. */
export interface PaintedText {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Every string chart host `hostIndex` paints — tick labels, axis names,
 * legend items, data labels — with its transformed bounding box, and the
 * canvas size they must fit in. Hidden elements (e.g. ticks thinned by
 * `hideOverlap`) are left out, so the boxes are what a reader sees.
 */
export function paintedTexts(
  page: Page,
  hostIndex: number,
): Promise<{ width: number; height: number; texts: PaintedText[] }> {
  return page.evaluate((hi) => {
    const host = document.querySelectorAll<HTMLElement>("[data-echarts-theme]")[
      hi
    ];
    const chart = (host as unknown as { echartsInstance?: PaintedChart })
      .echartsInstance;
    if (!chart) throw new Error(`chart host ${hi} has no echartsInstance`);
    const texts = chart
      .getZr()
      .storage.getDisplayList(true)
      .filter(
        (el) => typeof el.style?.text === "string" && el.style.text !== "",
      )
      .map((el) => {
        const box = el.getBoundingRect().clone();
        if (el.transform) box.applyTransform(el.transform);
        const { x, y, width, height } = box;
        return { text: el.style!.text!, x, y, width, height };
      });
    return { width: chart.getWidth(), height: chart.getHeight(), texts };
  }, hostIndex);
}

/**
 * A sankey's painted labels as a reader sees them: every node carries its
 * name, no label runs past the host's box (a clipped name is unreadable),
 * and no two edge labels stack closer than `minGap` px (a 1–2 px stack
 * reads as one number). The node names come from the applied option, so the
 * check follows the data rather than a list written down here.
 *
 * @example
 * await expectSankeyLabelsIntact(page, 5);
 */
export async function expectSankeyLabelsIntact(
  page: Page,
  hostIndex: number,
  minGap = 4,
): Promise<void> {
  const names = ((await optionAt(page, hostIndex)).series[0]?.data ?? []).map(
    (datum) => (datum as { name?: unknown }).name,
  );
  expect(names.length, `sankey ${hostIndex} nodes`).toBeGreaterThan(0);
  // A resize repaints, so wait for the node labels of the current layout.
  await expect
    .poll(async () => {
      const painted = (await paintedTexts(page, hostIndex)).texts;
      return names.filter((name) => painted.some((text) => text.text === name))
        .length;
    })
    .toBe(names.length);

  const { width, texts } = await paintedTexts(page, hostIndex);
  const outside = texts
    .filter((text) => text.x + text.width > width + 0.5)
    .map(
      (text) =>
        `${text.text} ends at ${Math.round(text.x + text.width)} of ${width}`,
    );
  expect(outside, `sankey ${hostIndex} labels outside its box`).toEqual([]);

  const edges = texts
    .filter((text) => !names.includes(text.text))
    .sort((a, b) => a.y - b.y);
  // An edge label must not sit on a node's name — the two read as one word.
  const nodeBoxes = texts.filter((text) => names.includes(text.text));
  const covered = edges.flatMap((edge) =>
    nodeBoxes
      .filter((node) => boxesOverlap(edge, node))
      .map((node) => `${edge.text} over ${node.text}`),
  );
  expect(covered, `sankey ${hostIndex} edges over node names`).toEqual([]);

  const stacked = edges
    .slice(1)
    .map((edge, index) => {
      const above = edges[index]!;
      return {
        pair: `${above.text} / ${edge.text}`,
        gap: Math.round(edge.y - (above.y + above.height)),
      };
    })
    .filter(({ gap }) => gap < minGap);
  expect(stacked, `sankey ${hostIndex} stacked edge labels`).toEqual([]);
}

/**
 * True when two painted label boxes share pixels, each shrunk by a pixel so
 * boxes that merely touch do not count.
 */
function boxesOverlap(a: PaintedText, b: PaintedText): boolean {
  return (
    a.x + a.width - 1 > b.x &&
    b.x + b.width - 1 > a.x &&
    a.y + a.height - 1 > b.y &&
    b.y + b.height - 1 > a.y
  );
}

interface PaintedBox {
  x: number;
  y: number;
  width: number;
  height: number;
  clone(): PaintedBox;
  applyTransform(matrix: number[]): void;
}

/** The zrender surface `paintedTexts` walks. */
interface PaintedChart {
  getWidth(): number;
  getHeight(): number;
  getZr(): {
    storage: {
      getDisplayList(update: boolean): {
        style?: { text?: string };
        transform?: number[];
        getBoundingRect(): PaintedBox;
      }[];
    };
  };
}

/**
 * The point-label texts of chart host `hostIndex`'s first series — each
 * data point run through the applied `label.formatter`.
 */
export function pointLabelTexts(
  page: Page,
  hostIndex: number,
): Promise<string[]> {
  return page.evaluate((hi) => {
    const host = document.querySelectorAll<HTMLElement>("[data-echarts-theme]")[
      hi
    ];
    const chart = (host as unknown as { echartsInstance?: LabelledChart })
      .echartsInstance;
    if (!chart) throw new Error(`chart host ${hi} has no echartsInstance`);
    const series = chart.getOption()["series"]?.[0];
    const formatter = series?.label?.formatter;
    if (!formatter) throw new Error(`chart host ${hi} has no label formatter`);
    return (series?.data ?? []).map((value) => formatter({ value }));
  }, hostIndex);
}

/**
 * How many charts `pages/weekly-review.md` draws: the nine authored figures
 * plus the **By region** repeat's one line chart per region.
 */
export const WEEKLY_REVIEW_CHART_COUNT = 12;

/**
 * The weekly-review page's charts and first result table are drawn with no
 * inline error alert — the ready check a browser spec uses before asserting
 * on a page's query output.
 *
 * @example
 * await page.goto(`${server.url}weekly-review/`);
 * await expectWeeklyReviewChartReady(page);
 */
export async function expectWeeklyReviewChartReady(page: Page): Promise<void> {
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Weekly review",
  );
  await expect
    .poll(() => page.locator("canvas").count(), { timeout: 20_000 })
    .toBeGreaterThan(0);
  await expect(page.locator("table").first()).toBeVisible();
  await expect(page.locator('[role="alert"]')).toHaveCount(0);
}

/** How many charts `pages/quarterly-review.md` draws: the candles, the bridge and the combo. */
const QUARTERLY_REVIEW_CHART_COUNT = 3;

/**
 * Opens quarterly-review on the dev server at `url` and waits for its three
 * charts' first finished paint.
 */
export async function openQuarterlyReviewCharts(
  page: Page,
  url: string,
): Promise<void> {
  await page.goto(`${url}quarterly-review`);
  await expect(readyCharts(page)).toHaveCount(QUARTERLY_REVIEW_CHART_COUNT);
}

/** The orders dashboard's charts: the region bar, the weekly line, the donut, the funnel, the session treemap, the channel flow, the checkout radar, the checkout ring and the sessions bar. */
const ORDERS_DASHBOARD_CHART_COUNT = 9;

/**
 * Opens the orders dashboard on the dev server at `url` and waits for all
 * its charts' first finished paint.
 */
export async function openOrdersDashboardCharts(
  page: Page,
  url: string,
): Promise<void> {
  await page.goto(`${url}orders-dashboard`);
  await expect(readyCharts(page)).toHaveCount(ORDERS_DASHBOARD_CHART_COUNT);
}

/**
 * Opens weekly-review on the dev server at `url` and waits for all its
 * charts' first finished paint — the baseline every chart spec reads from.
 */
export async function openWeeklyReviewCharts(
  page: Page,
  url: string,
): Promise<void> {
  await page.goto(`${url}weekly-review`);
  await expect(readyCharts(page)).toHaveCount(WEEKLY_REVIEW_CHART_COUNT);
}

/** Scatter series names once the cross-filter re-query repainted it. */
export async function expectScatterRegions(
  page: Page,
  regions: string[],
): Promise<void> {
  await expect
    .poll(async () => (await optionAt(page, 1)).series.map((s) => s.name))
    .toEqual(regions);
}

/**
 * The cross-filter round trip on weekly-review at `url`: clicking the first
 * chart's West point re-queries through the worker and repaints the scatter
 * West-only, with a clean console. Every query is a worker post, so the
 * count rising after the click is the re-query and the repaint is the round
 * trip landing.
 */
export async function expectCrossfilterRequery(
  page: Page,
  url: string,
): Promise<void> {
  const errors = collectConsoleErrors(page);
  await instrumentWorkerPosts(page);
  await openWeeklyReviewCharts(page, url);

  await chartHosts(page).nth(0).scrollIntoViewIfNeeded();
  const postsBefore = await workerPosts(page);
  const west = await chartPoint(page, 0, [0, 3000]);
  await page.mouse.click(west.x, west.y);

  await expectScatterRegions(page, ["West"]);
  expect(await workerPosts(page)).toBeGreaterThan(postsBefore);
  expect(errors).toEqual([]);
}

/** The colours a chart's live model resolved from its theme and option. */
export interface ChartPaint {
  axisLabel: string;
  axisLine: string;
  splitLine: string;
  tooltipBackground: string;
  tooltipBorder: string;
  firstSeries: string;
}

/**
 * The colours chart host `hostIndex` paints its first category/value axis
 * pair and tooltip with — read off the engine's merged model, so a theme
 * colour and an option colour read alike.
 */
export function chartPaintAt(
  page: Page,
  hostIndex: number,
): Promise<ChartPaint> {
  return page.evaluate((hi) => {
    type Model = { get(path: string | string[]): string };
    const host = document.querySelectorAll<HTMLElement>("[data-echarts-theme]")[
      hi
    ];
    const chart = (
      host as unknown as {
        echartsInstance?: {
          getModel(): { getComponent(type: string, index: number): Model };
          getOption(): { color?: string[] };
        };
      }
    ).echartsInstance;
    if (!chart) throw new Error(`chart host ${hi} has no echartsInstance`);
    const model = chart.getModel();
    const xAxis = model.getComponent("xAxis", 0);
    const yAxis = model.getComponent("yAxis", 0);
    const tooltip = model.getComponent("tooltip", 0);
    return {
      axisLabel: xAxis.get(["axisLabel", "color"]),
      axisLine: xAxis.get(["axisLine", "lineStyle", "color"]),
      splitLine: yAxis.get(["splitLine", "lineStyle", "color"]),
      tooltipBackground: tooltip.get("backgroundColor"),
      tooltipBorder: tooltip.get("borderColor"),
      firstSeries: chart.getOption().color?.[0] ?? "",
    };
  }, hostIndex);
}

/** One bar as drawn: its fill and the hover states it holds right now. */
export interface DrawnBar {
  fill: string;
  states: string[];
}

/**
 * One rectangle series 0 drew, in the host's pixels: its box, its fill and
 * the states it holds. A `custom` series lays its geometry out in
 * `renderItem`, so the applied option carries no bars and the drawn shapes
 * are the evidence.
 */
export interface DrawnRect {
  x: number;
  y: number;
  width: number;
  height: number;
  fill: string;
  states: string[];
}

/**
 * Every rectangle series 0 of chart host `index` draws, in draw order — a
 * bar's slot, a histogram's bin, or a `custom` series' own geometry. `fill`
 * is the style the render pass wrote, canonicalised through a canvas so a
 * state transition's `rgba(0,114,178,1)` and the visual's `#0072b2` read
 * back in one spelling; compare it against a theme token with `paintedRgb`.
 *
 * @example
 * const bars = await seriesRects(page, 1); // a waterfall's six bars
 */
export function seriesRects(page: Page, index: number): Promise<DrawnRect[]> {
  return page.evaluate((i) => {
    const host = document.querySelectorAll<HTMLElement>("[data-echarts-theme]")[
      i
    ];
    const chart = (
      host as unknown as {
        echartsInstance?: {
          getModel(): { getSeriesByIndex(index: number): unknown };
          getViewOfSeriesModel(model: unknown): {
            group: {
              traverse(
                visit: (el: {
                  type: string;
                  shape?: {
                    x?: number;
                    y?: number;
                    width?: number;
                    height?: number;
                  };
                  style?: { fill?: unknown };
                  currentStates: string[];
                }) => void,
              ): void;
            };
          };
        };
      }
    ).echartsInstance;
    if (!chart) throw new Error(`chart host ${i} has no echartsInstance`);
    const canonical = document.createElement("canvas").getContext("2d");
    if (!canonical) throw new Error("no 2d context to normalise bar fills");
    const series = chart.getModel().getSeriesByIndex(0);
    const rects: {
      x: number;
      y: number;
      width: number;
      height: number;
      fill: string;
      states: string[];
    }[] = [];
    chart.getViewOfSeriesModel(series).group.traverse((el) => {
      if (el.type !== "rect" || el.shape === undefined) return;
      canonical.fillStyle = String(el.style?.fill);
      rects.push({
        x: Number(el.shape.x),
        y: Number(el.shape.y),
        width: Number(el.shape.width),
        height: Number(el.shape.height),
        fill: String(canonical.fillStyle),
        states: [...el.currentStates],
      });
    });
    return rects;
  }, index);
}

/**
 * Every bar of series 0 on chart host `index`, in bin order, as drawn — a
 * brush's out-of-brush visual and the hover states change what is on
 * screen without touching the applied option.
 */
export async function drawnBars(
  page: Page,
  index: number,
): Promise<DrawnBar[]> {
  const rects = await seriesRects(page, index);
  return rects.map(({ fill, states }) => ({ fill, states }));
}

/**
 * The page-space center of legend item `name` on chart host `hostIndex`.
 * The canvas renderer draws the legend as zrender text, so the label is
 * found in the display list and its transformed rect lifted to viewport
 * space. The host scrolls to the viewport's bottom edge first — centered,
 * the sticky filter bar covers the chart's top-docked legend.
 */
export async function legendItemPoint(
  page: Page,
  hostIndex: number,
  name: string,
): Promise<PagePoint> {
  return page.evaluate(
    ([hi, label]) => {
      interface TextElement {
        style?: { text?: string };
        getBoundingRect(): {
          clone(): {
            applyTransform(m: unknown): void;
            x: number;
            y: number;
            width: number;
            height: number;
          };
        };
        getComputedTransform(): unknown;
      }
      const host = document.querySelectorAll<HTMLElement>(
        "[data-echarts-theme]",
      )[hi];
      if (!host) throw new Error(`chart host ${hi} not in the document`);
      host.scrollIntoView({ block: "end" });
      const chart = (
        host as unknown as {
          echartsInstance?: {
            getZr(): { storage: { getDisplayList(): TextElement[] } };
          };
        }
      ).echartsInstance;
      if (!chart) throw new Error(`chart host ${hi} has no echartsInstance`);
      const text = chart
        .getZr()
        .storage.getDisplayList()
        .find((el) => el.style?.text === label);
      if (!text) throw new Error(`no legend label "${label}" on host ${hi}`);
      const box = text.getBoundingRect().clone();
      box.applyTransform(text.getComputedTransform());
      const rect = host.getBoundingClientRect();
      return {
        x: rect.left + box.x + box.width / 2,
        y: rect.top + box.y + box.height / 2,
      };
    },
    [hostIndex, name] as const,
  );
}

/**
 * Presses at `from`, drags to `to` in eight moves and releases — the
 * gesture that draws a chart's brush.
 */
export async function dragAcross(
  page: Page,
  from: PagePoint,
  to: PagePoint,
): Promise<void> {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await page.mouse.up();
}
