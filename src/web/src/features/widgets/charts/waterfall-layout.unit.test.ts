import { describe, expect, it } from "vitest";
import { BAR_MAX_WIDTH_PX } from "./to-option";
import {
  BAR_WIDTH_RATIO,
  CONNECTOR_ALPHA,
  CONNECTOR_WIDTH_PX,
  LABEL_FONT_SIZE,
  LABEL_SIDE_PADDING_PX,
  MIN_BAR_HEIGHT_PX,
  belowLabelRoomPx,
  labelPlacement,
  labelsFit,
  measureLabelPx,
  requiredAxisFloor,
  resolveBarWidth,
} from "./waterfall-layout";

/** The plot every floor test reads against: zero at the bottom, 100 at the top. */
const PLOT = { extentMin: 0, extentMax: 100, plotHeightPx: 200 } as const;
/** The label room a default-size label needs: fontSize + gap + 2. */
const ROOM_PX = belowLabelRoomPx(LABEL_FONT_SIZE);
/** That room in data units over `PLOT` — the amount a floor move costs. */
const ROOM_UNITS =
  (ROOM_PX / PLOT.plotHeightPx) * (PLOT.extentMax - PLOT.extentMin);

describe("resolveBarWidth", () => {
  it("takes a fixed share of a narrow slot, so connectors keep visible length", () => {
    expect(resolveBarWidth(50)).toBe(50 * BAR_WIDTH_RATIO);
  });

  it("caps a wide slot at the bar family's maximum", () => {
    expect(resolveBarWidth(400)).toBe(BAR_MAX_WIDTH_PX);
  });

  it("is zero before the chart has measured", () => {
    for (const slot of [0, -10, Number.NaN, Number.POSITIVE_INFINITY]) {
      // Act
      const width = resolveBarWidth(slot);

      // Assert
      expect(width, `slot ${slot}`).toBe(0);
    }
  });
});

describe("measureLabelPx", () => {
  it("estimates a label at 0.6 em per character", () => {
    expect(measureLabelPx("+1,250", 10)).toBeCloseTo(6 * 10 * 0.6);
  });

  it("defaults to the waterfall's label size", () => {
    expect(measureLabelPx("12")).toBeCloseTo(2 * LABEL_FONT_SIZE * 0.6);
  });

  it("measures an empty label as zero width and ignores an unusable font size", () => {
    expect(measureLabelPx("")).toBe(0);
    expect(measureLabelPx("12", Number.NaN)).toBe(0);
    expect(measureLabelPx("12", 0)).toBe(0);
  });
});

describe("labelsFit", () => {
  it("keeps labels when the widest fits in one slot with side padding on each side", () => {
    expect(labelsFit(40, 40 + 2 * LABEL_SIDE_PADDING_PX)).toBe(true);
    expect(labelsFit(40, 40 + 2 * LABEL_SIDE_PADDING_PX - 1)).toBe(false);
  });

  it("hides labels before the chart has measured a slot", () => {
    expect(labelsFit(10, 0)).toBe(false);
  });
});

describe("labelPlacement", () => {
  it("puts the label above a bar that rises or stays level", () => {
    expect(labelPlacement({ start: 10, end: 40 })).toBe("above");
    expect(labelPlacement({ start: 10, end: 10 })).toBe("above");
  });

  it("puts the label below a bar that falls", () => {
    expect(labelPlacement({ start: 40, end: 10 })).toBe("below");
  });
});

describe("requiredAxisFloor", () => {
  it("leaves the axis alone when no label sits below a bar", () => {
    const floor = requiredAxisFloor({
      ...PLOT,
      steps: [{ start: 0, end: 40 }],
    });

    expect(floor).toBeUndefined();
  });

  it("leaves the axis alone when the lowest below-label bar clears the floor", () => {
    const floor = requiredAxisFloor({
      ...PLOT,
      steps: [{ start: 40, end: 20 }],
    });

    expect(floor).toBeUndefined();
  });

  it("lowers the floor by the whole label room when a bar ends at the floor", () => {
    const floor = requiredAxisFloor({
      ...PLOT,
      steps: [{ start: 40, end: 0 }],
    });

    expect(floor).toBeCloseTo(-ROOM_UNITS);
  });

  it("lowers the floor only by the shortfall when the bar ends just above it", () => {
    const floor = requiredAxisFloor({
      ...PLOT,
      steps: [{ start: 20, end: 5 }],
    });

    expect(floor).toBeCloseTo(5 - ROOM_UNITS);
  });

  it("reserves more room for a larger label", () => {
    const floor = requiredAxisFloor({
      ...PLOT,
      steps: [{ start: 20, end: 5 }],
      labelRoomPx: 2 * ROOM_PX,
    });

    expect(floor).toBeCloseTo(5 - 2 * ROOM_UNITS);
  });

  it("reads the lowest below-label bar when several fall", () => {
    const floor = requiredAxisFloor({
      ...PLOT,
      steps: [
        { start: 60, end: 30 },
        { start: 20, end: 5 },
      ],
    });

    expect(floor).toBeCloseTo(5 - ROOM_UNITS);
  });

  it("is a no-op before the chart has measured or over a flat extent", () => {
    const below = [{ start: 20, end: 0 }];

    expect(
      requiredAxisFloor({ ...PLOT, steps: below, plotHeightPx: 0 }),
    ).toBeUndefined();
    expect(
      requiredAxisFloor({
        ...PLOT,
        steps: below,
        extentMin: 10,
        extentMax: 10,
      }),
    ).toBeUndefined();
  });
});

describe("waterfall drawing constants", () => {
  it("draws a zero change as a hairline bar", () => {
    expect(MIN_BAR_HEIGHT_PX).toBe(1);
  });

  it("draws a faint, sub-pixel connector", () => {
    expect(CONNECTOR_WIDTH_PX).toBeLessThan(1);
    expect(CONNECTOR_ALPHA).toBeGreaterThan(0);
    expect(CONNECTOR_ALPHA).toBeLessThan(1);
  });
});
