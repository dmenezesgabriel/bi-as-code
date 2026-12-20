import { afterEach, describe, expect, it } from "vitest";
import { chartOptionForPaper } from "./paper-option";
import type { ChartOption } from "./types";

const ANIMATED: ChartOption = {
  animation: true,
  xAxis: { type: "category", data: ["North", "South"] },
  yAxis: {},
  series: [{ type: "bar", data: [1, 2] }],
};

function printing(on: boolean): void {
  if (on) document.documentElement.dataset.printing = "";
  else delete document.documentElement.dataset.printing;
}

afterEach(() => {
  printing(false);
});

describe("chartOptionForPaper", () => {
  it("leaves the option untouched on screen", () => {
    expect(chartOptionForPaper(ANIMATED)).toBe(ANIMATED);
  });

  it("draws without the entry animation while the page prints", () => {
    printing(true);

    const paper = chartOptionForPaper(ANIMATED);

    expect(paper.animation).toBe(false);
    expect(paper).toMatchObject({
      xAxis: ANIMATED.xAxis,
      series: ANIMATED.series,
    });
    expect(paper).not.toBe(ANIMATED);
  });
});
