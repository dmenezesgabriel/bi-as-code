import { describe, expect, it } from "vitest";
import { SECOND_AXIS_RESERVE_PX, secondAxisOption } from "./second-axis";
import { gridOption } from "./to-option";

/** The tick formatter an axis option carries — the only field echarts calls. */
function tickFormatter(
  axis: Record<string, unknown>,
): (value: unknown) => string {
  const axisLabel = axis.axisLabel as { formatter: (value: unknown) => string };
  return axisLabel.formatter;
}

describe("secondAxisOption", () => {
  it("sits on the right edge and draws no gridlines of its own", () => {
    const axis = secondAxisOption({ yFmt: "usd0" });

    expect(axis).toMatchObject({
      type: "value",
      position: "right",
      splitLine: { show: false },
    });
  });

  it("formats its tick labels with the caller's code", () => {
    const formatter = tickFormatter(secondAxisOption({ yFmt: "usd0" }));

    expect(formatter(1_250_000)).toBe("$1,250,000");
  });

  it("keeps a whole range's ticks on whole numbers", () => {
    const axis = secondAxisOption(
      { yFmt: "num0" },
      { min: 0, max: 3, whole: true },
    );

    expect(axis.minInterval).toBe(1);
  });

  it("leaves a fractional range's ticks alone", () => {
    const axis = secondAxisOption({ yFmt: "num2" }, { min: 0, max: 0.5 });

    expect(axis.minInterval).toBeUndefined();
  });

  it("names the axis when the caller gives it a title", () => {
    const axis = secondAxisOption({ yTitle: "Volume", yFmt: "num0" });

    expect(axis.name).toBe("Volume");
  });
});

describe("SECOND_AXIS_RESERVE_PX", () => {
  it("is a positive gutter wider than the default right margin", () => {
    const defaultRight = Number(gridOption(true).right);

    expect(SECOND_AXIS_RESERVE_PX).toBeGreaterThan(0);
    expect(SECOND_AXIS_RESERVE_PX).toBeGreaterThan(defaultRight);
  });

  it("is the right margin the grid takes when a caller asks for it", () => {
    expect(gridOption(true, SECOND_AXIS_RESERVE_PX)).toMatchObject({
      right: SECOND_AXIS_RESERVE_PX,
    });
  });
});
