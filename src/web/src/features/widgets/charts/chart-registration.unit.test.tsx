import { render, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { EChart } from "./echart";
import {
  chartFeaturesFor,
  isChartFeatureLoaded,
  loadChartFeatures,
  type ChartFeature,
} from "./chart-registration";
import type { ChartOption } from "./types";

describe("chartFeaturesFor", () => {
  it.each([
    [{ series: [{ type: "bar" }] }, "canvas", []],
    [{ series: [{ type: "line" }, { type: "scatter" }] }, "canvas", []],
    [{ series: [{ type: "pie" }] }, "canvas", ["pie"]],
    [{ series: [{ type: "funnel" }] }, "canvas", ["funnel"]],
    [{ series: [{ type: "treemap" }] }, "canvas", ["treemap"]],
    [{ series: [{ type: "sankey" }] }, "canvas", ["sankey"]],
    [{ series: [{ type: "candlestick" }] }, "canvas", ["candlestick"]],
    [{ series: [{ type: "custom" }] }, "canvas", ["waterfall"]],
    [{ series: [{ type: "heatmap" }], visualMap: {} }, "canvas", ["heatmap"]],
    [
      {
        baseOption: {
          calendar: {},
          series: [{ type: "heatmap" }],
        },
        media: [],
      },
      "canvas",
      ["calendar"],
    ],
    [
      { geo: {}, series: [{ type: "map" }, { type: "scatter" }] },
      "canvas",
      ["map"],
    ],
    [{ radar: {}, series: [{ type: "radar" }] }, "canvas", ["radar"]],
    [{ polar: {}, series: [{ type: "bar" }] }, "canvas", ["polar"]],
    [{ series: [{ type: "bar" }] }, "svg", ["svg"]],
  ] as const)(
    "maps %j with %s renderer to %j",
    (option, renderer, expected) => {
      expect(chartFeaturesFor(option as ChartOption, renderer)).toEqual(
        expected,
      );
    },
  );

  it("ignores series types named after Object.prototype members", () => {
    // Arrange
    const option = {
      series: [{ type: "constructor" }, { type: "toString" }, { type: "pie" }],
    } as unknown as ChartOption;

    // Act
    const features = chartFeaturesFor(option, "canvas");

    // Assert
    expect(features).toEqual(["pie"]);
  });
});

describe("on-demand chart registration", () => {
  it("loads only the families a chart needs", async () => {
    expect(isChartFeatureLoaded("svg")).toBe(false);
    expect(isChartFeatureLoaded("pie")).toBe(false);

    const cartesian = render(
      <EChart
        option={{
          animation: false,
          xAxis: { type: "category", data: ["A"] },
          yAxis: {},
          series: [{ type: "bar", data: [1] }],
        }}
        renderer="svg"
      />,
    );
    await waitFor(() =>
      expect(
        cartesian.container.querySelector("[data-echarts-ready]"),
      ).not.toBeNull(),
    );
    expect(isChartFeatureLoaded("svg")).toBe(true);
    expect(isChartFeatureLoaded("pie")).toBe(false);

    const pie = render(
      <EChart
        option={{
          animation: false,
          series: [
            {
              type: "pie",
              data: [
                { name: "A", value: 1 },
                { name: "B", value: 2 },
              ],
            },
          ],
        }}
        renderer="svg"
      />,
    );
    await waitFor(() =>
      expect(
        pie.container.querySelector("[data-echarts-ready]"),
      ).not.toBeNull(),
    );
    expect(isChartFeatureLoaded("pie")).toBe(true);
    expect(isChartFeatureLoaded("funnel")).toBe(false);
  });

  it("shares one load per feature between concurrent callers", async () => {
    const [first, second] = await Promise.all([
      loadChartFeatures(["treemap"]),
      loadChartFeatures(["treemap"]),
    ]);

    expect(first).toBeUndefined();
    expect(second).toBeUndefined();
    expect(isChartFeatureLoaded("treemap")).toBe(true);
  });

  it("rejects an unknown feature instead of reading a loader from the prototype", async () => {
    // Arrange
    const unknown = "constructor" as unknown as ChartFeature;

    // Act / Assert
    await expect(loadChartFeatures([unknown])).rejects.toThrow(
      /unknown chart feature "constructor"/,
    );
  });
});
