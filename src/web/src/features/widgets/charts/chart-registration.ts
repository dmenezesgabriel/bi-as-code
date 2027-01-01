import type { ChartOption, ChartRenderer } from "./types";

/** The chart engine pieces that register on demand. */
export type ChartFeature =
  | "pie"
  | "funnel"
  | "treemap"
  | "sankey"
  | "candlestick"
  | "heatmap"
  | "calendar"
  | "map"
  | "radar"
  | "polar"
  | "waterfall"
  | "svg";

// Maps, not plain objects: data keys would otherwise reach the prototype.
const SERIES_FEATURES: ReadonlyMap<string, ChartFeature> = new Map([
  ["pie", "pie"],
  ["funnel", "funnel"],
  ["treemap", "treemap"],
  ["sankey", "sankey"],
  ["candlestick", "candlestick"],
  ["heatmap", "heatmap"],
  ["map", "map"],
  ["radar", "radar"],
  ["custom", "waterfall"],
]);

const LOADERS: ReadonlyMap<ChartFeature, () => Promise<unknown>> = new Map([
  ["pie", () => import("./registrations/register-pie")],
  ["funnel", () => import("./registrations/register-funnel")],
  ["treemap", () => import("./registrations/register-treemap")],
  ["sankey", () => import("./registrations/register-sankey")],
  ["candlestick", () => import("./registrations/register-candlestick")],
  ["heatmap", () => import("./registrations/register-heatmap")],
  ["calendar", () => import("./registrations/register-calendar")],
  ["map", () => import("./registrations/register-map")],
  ["radar", () => import("./registrations/register-radar")],
  ["polar", () => import("./registrations/register-polar")],
  ["waterfall", () => import("./registrations/register-waterfall")],
  ["svg", () => import("./registrations/register-svg")],
]);

const loaded = new Set<ChartFeature>();
const pending = new Map<ChartFeature, Promise<void>>();

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function seriesTypes(record: Record<string, unknown>): string[] {
  const series = record.series;
  const list = Array.isArray(series) ? series : [series];
  return list.flatMap((entry) => {
    if (!isRecord(entry) || typeof entry.type !== "string") return [];
    return [entry.type];
  });
}

/**
 * The on-demand registrations an ECharts option and renderer need beyond the
 * base cartesian registration. Calendar's `baseOption` holds its series and
 * calendar coordinate, and its `media` query needs the timeline component.
 *
 * @example
 * chartFeaturesFor({ series: [{ type: "pie" }] }); // → ["pie"]
 */
export function chartFeaturesFor(
  option: ChartOption,
  renderer: ChartRenderer = "canvas",
): ChartFeature[] {
  const features = new Set<ChartFeature>();
  if (renderer === "svg") features.add("svg");
  const records: Record<string, unknown>[] = [];
  if (isRecord(option)) {
    records.push(option);
    if (isRecord(option.baseOption)) records.push(option.baseOption);
  }
  const calendar = records.some(
    (record) => record.calendar !== undefined || record.media !== undefined,
  );
  if (calendar) features.add("calendar");
  for (const record of records) {
    addRecordFeatures(record, calendar, features);
  }
  return [...features];
}

function addRecordFeatures(
  record: Record<string, unknown>,
  calendar: boolean,
  features: Set<ChartFeature>,
): void {
  for (const type of seriesTypes(record)) {
    const feature = SERIES_FEATURES.get(type);
    if (feature === undefined) continue;
    if (feature === "heatmap" && calendar) continue;
    features.add(feature);
  }
  if (record.geo !== undefined) features.add("map");
  if (record.polar !== undefined) features.add("polar");
  if (record.radar !== undefined) features.add("radar");
}

/**
 * Whether every listed feature has finished registering.
 *
 * @example
 * isChartFeatureLoaded("pie"); // false until the pie family chunk lands
 */
export function isChartFeatureLoaded(feature: ChartFeature): boolean {
  return loaded.has(feature);
}

/**
 * Loads and registers every listed feature once; concurrent callers share the
 * same promise per feature. A failed import clears the pending entry so a
 * later attempt can retry.
 *
 * @example
 * await loadChartFeatures(["pie", "svg"]);
 */
export function loadChartFeatures(
  features: readonly ChartFeature[],
): Promise<void> {
  return Promise.all(
    features.filter((feature) => !loaded.has(feature)).map(loadFeature),
  ).then(() => undefined);
}

function loadFeature(feature: ChartFeature): Promise<void> {
  const existing = pending.get(feature);
  if (existing !== undefined) return existing;
  const loader = LOADERS.get(feature);
  if (loader === undefined) {
    return Promise.reject(
      new Error(
        `unknown chart feature ${JSON.stringify(feature)}; expected one of: ${[...LOADERS.keys()].join(", ")}`,
      ),
    );
  }
  const promise = loader().then(
    () => {
      loaded.add(feature);
      pending.delete(feature);
    },
    (error: unknown) => {
      pending.delete(feature);
      throw error;
    },
  );
  pending.set(feature, promise);
  return promise;
}
