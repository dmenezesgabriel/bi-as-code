import { describe, expect, it } from "vitest";
import * as chartFamily from "./chart-family";
import { loadChartFamily } from "./chart-family-loader";

const CHART_WIDGETS = [
  "AreaChart",
  "BarChart",
  "CalendarHeatmap",
  "CandlestickChart",
  "ComboChart",
  "FunnelChart",
  "Heatmap",
  "Histogram",
  "LineChart",
  "MapWidget",
  "PieChart",
  "PolarChart",
  "RadarChart",
  "SankeyChart",
  "ScatterChart",
  "Treemap",
  "WaterfallChart",
] as const;

describe("chart family", () => {
  it("exports every chart widget from one module", () => {
    expect(Object.keys(chartFamily).sort()).toEqual([...CHART_WIDGETS].sort());
  });

  it("loads the family through one shared promise", async () => {
    const first = loadChartFamily();

    expect(loadChartFamily()).toBe(first);
    expect((await first).BarChart).toBeTypeOf("function");
  });
});
