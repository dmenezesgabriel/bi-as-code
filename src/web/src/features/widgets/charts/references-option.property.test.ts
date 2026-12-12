import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { LIGHT_CHART_TOKENS } from "./chart-tokens.fixture";
import { referenceOverlay } from "./references-option";
import type {
  ChartReferenceAreaSpec,
  ChartReferenceLineSpec,
  ChartReferencePointSpec,
} from "./types";

const lineSpecArb = fc
  .record({
    y: fc.double({ min: -1e9, max: 1e9, noNaN: true }),
    label: fc.option(fc.stringMatching(/^[A-Za-z ]{1,12}$/), {
      nil: undefined,
    }),
    hideValue: fc.boolean(),
    style: fc.constantFrom("solid", "dashed", "dotted" as const),
  })
  .map(({ y, label, hideValue, style }): ChartReferenceLineSpec => ({
    kind: "line",
    y,
    label,
    hideValue,
    style,
  }));

function build(specs: readonly ChartReferenceLineSpec[]) {
  return referenceOverlay(specs, {
    tokens: LIGHT_CHART_TOKENS,
    xType: "value",
  });
}

interface LineProbe {
  readonly silent?: boolean;
  readonly data?: readonly unknown[];
  readonly markLine?: {
    readonly data?: readonly { readonly yAxis?: number }[];
    readonly label?: {
      readonly show?: boolean;
      readonly formatter?: () => string;
    };
  };
}

describe("referenceOverlay line invariants", () => {
  it("draws one silent, dataless overlay per spec, in author order", () => {
    fc.assert(
      fc.property(fc.array(lineSpecArb, { maxLength: 12 }), (specs) => {
        const built = build(specs);
        expect(built.series).toHaveLength(specs.length);
        const probes = built.series as readonly LineProbe[];
        probes.forEach((probe, index) => {
          expect(probe.silent).toBe(true);
          expect(probe.data).toEqual([]);
          expect(probe.markLine?.data?.[0]?.yAxis).toBe(specs[index]!.y);
        });
      }),
    );
  });

  it("carries each y into the values its axis must include", () => {
    fc.assert(
      fc.property(fc.array(lineSpecArb, { maxLength: 12 }), (specs) => {
        const built = build(specs);
        expect(built.yValues).toEqual(specs.map((spec) => spec.y));
        expect(built.y2Values).toEqual([]);
        expect(built.xValues).toEqual([]);
      }),
    );
  });

  it("never prints a value under hideValue, and always shows a label when one is given", () => {
    fc.assert(
      fc.property(lineSpecArb, (spec) => {
        const mark = (build([spec]).series[0] as LineProbe).markLine;
        const text = mark?.label?.formatter?.() ?? "";

        if (spec.hideValue === true) {
          expect(text).toBe(spec.label ?? "");
        } else if (spec.label !== undefined) {
          expect(text.startsWith(`${spec.label} (`)).toBe(true);
          expect(text.endsWith(")")).toBe(true);
        } else {
          expect(text.length).toBeGreaterThan(0);
        }
        expect(mark?.label?.show).toBe(text !== "");
      }),
    );
  });

  it("keeps the reported description in step with the specs", () => {
    fc.assert(
      fc.property(fc.array(lineSpecArb, { maxLength: 8 }), (specs) => {
        const built = build(specs);
        if (specs.length === 0) {
          expect(built.description).toBe("");
          return;
        }
        expect(built.description.startsWith(", with ")).toBe(true);
        const phrases = built.description.slice(", with ".length);
        expect(phrases.split(", with ")).toHaveLength(specs.length);
      }),
    );
  });
});

const areaSpecArb = fc
  .record({
    xMin: fc.option(fc.integer({ min: -1000, max: 1000 }), { nil: undefined }),
    xMax: fc.option(fc.integer({ min: -1000, max: 1000 }), { nil: undefined }),
    yMin: fc.option(fc.integer({ min: -1000, max: 1000 }), { nil: undefined }),
    yMax: fc.option(fc.integer({ min: -1000, max: 1000 }), { nil: undefined }),
    label: fc.option(fc.stringMatching(/^[A-Za-z ]{1,12}$/), {
      nil: undefined,
    }),
  })
  .filter(({ xMin, xMax, yMin, yMax }) =>
    [xMin, xMax, yMin, yMax].some((bound) => bound !== undefined),
  )
  .map((bounds): ChartReferenceAreaSpec => ({ kind: "area", ...bounds }));

const pointSpecArb = fc
  .record({
    x: fc.oneof(fc.integer(), fc.stringMatching(/^[A-Za-z0-9 -]{1,10}$/)),
    y: fc.double({ min: -1e9, max: 1e9, noNaN: true }),
  })
  .map(({ x, y }): ChartReferencePointSpec => ({ kind: "point", x, y }));

interface MarkProbe {
  readonly silent?: boolean;
  readonly data?: readonly unknown[];
  readonly markArea?: {
    readonly data?: readonly (readonly Record<string, unknown>[])[];
  };
  readonly markPoint?: {
    readonly data?: readonly { readonly coord?: readonly unknown[] }[];
  };
}

describe("referenceOverlay band and point invariants", () => {
  it("draws every declared bound and omits the ones it was not given", () => {
    fc.assert(
      fc.property(areaSpecArb, (spec) => {
        const built = referenceOverlay([spec], {
          tokens: LIGHT_CHART_TOKENS,
          xType: "value",
        });
        const mark = built.series[0] as MarkProbe;
        const corners = mark.markArea?.data?.[0] ?? [];
        expect(corners).toHaveLength(2);

        expect(corners[0]?.xAxis).toBe(spec.xMin);
        expect(corners[1]?.xAxis).toBe(spec.xMax);
        expect(corners[0]?.yAxis).toBe(spec.yMin);
        expect(corners[1]?.yAxis).toBe(spec.yMax);
        expect(built.yValues).toEqual(
          [spec.yMin, spec.yMax].filter(
            (bound): bound is number => typeof bound === "number",
          ),
        );
      }),
    );
  });

  it("keeps a point's exact coordinate and reports its y to the axis", () => {
    fc.assert(
      fc.property(pointSpecArb, (spec) => {
        const built = referenceOverlay([spec], {
          tokens: LIGHT_CHART_TOKENS,
          xType: "value",
        });
        const mark = built.series[0] as MarkProbe;

        expect(mark.markPoint?.data).toEqual([{ coord: [spec.x, spec.y] }]);
        expect(built.yValues).toEqual([spec.y]);
        expect(built.xValues).toEqual([spec.x]);
      }),
    );
  });

  it("keeps every overlay silent and dataless", () => {
    fc.assert(
      fc.property(
        fc.array(fc.oneof(lineSpecArb, areaSpecArb, pointSpecArb), {
          maxLength: 10,
        }),
        (specs) => {
          const built = referenceOverlay(specs, {
            tokens: LIGHT_CHART_TOKENS,
            xType: "value",
          });
          expect(built.series).toHaveLength(specs.length);
          for (const series of built.series as readonly MarkProbe[]) {
            expect(series.silent).toBe(true);
            expect(series.data).toEqual([]);
          }
        },
      ),
    );
  });
});
