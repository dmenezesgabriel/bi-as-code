import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { LIGHT_CHART_TOKENS } from "./chart-tokens.fixture";
import { toWaterfallOption } from "./to-waterfall-option";
import type { WaterfallChartProps, WaterfallModel } from "./types";

/**
 * The waterfall option's drawing invariants, not one bridge: every step
 * draws exactly one bar, every gap between steps gets exactly one connector
 * when connectors are on, labels are all-or-nothing, and the axis floor
 * stays untouched while every label can sit above its bar.
 */

const PROPS: WaterfallChartProps = {
  data: "revenue_bridge",
  x: "stage",
  y: "amount",
};

const finite = fc.double({ noNaN: true, noDefaultInfinity: true });

const stepArb = fc.record({
  x: fc.string({ maxLength: 6 }),
  kind: fc.constantFrom(
    "increase" as const,
    "decrease" as const,
    "total" as const,
  ),
  value: finite,
  start: finite,
  end: finite,
  isComputedTotal: fc.boolean(),
});

const risingStepArb = fc
  .record({
    x: fc.string({ maxLength: 6 }),
    kind: fc.constantFrom("increase" as const, "total" as const),
    value: finite,
    start: finite,
    isComputedTotal: fc.boolean(),
    extra: fc.double({ min: 0, max: 1_000, noNaN: true }),
  })
  .map(({ start, extra, ...rest }) => ({ ...rest, start, end: start + extra }));

const modelArb = fc
  .array(stepArb, { maxLength: 12 })
  .map((steps): WaterfallModel => ({ steps }));

const risingModelArb = fc
  .array(risingStepArb, { maxLength: 12 })
  .map((steps): WaterfallModel => ({ steps }));

interface RenderNode {
  readonly type: string;
}

type RenderItem = (
  params: { readonly dataIndex: number },
  api: {
    coord(value: readonly unknown[]): readonly [number, number];
    size(value: readonly unknown[]): readonly [number, number];
  },
) => { readonly children: RenderNode[] } | undefined;

interface OptionProbe {
  readonly series?: readonly {
    readonly type?: string;
    readonly data?: readonly unknown[][];
    readonly renderItem?: RenderItem;
  }[];
  readonly yAxis?: { readonly min?: number };
}

/** A fixed slot and position: only the children's count is under test. */
function api(slot: number) {
  return {
    coord: (): readonly [number, number] => [0, 0],
    size: (): readonly [number, number] => [slot, 0],
  };
}

function optionOf(
  model: WaterfallModel,
  props: WaterfallChartProps = PROPS,
): OptionProbe {
  return toWaterfallOption(
    model,
    props,
    LIGHT_CHART_TOKENS,
  ) as unknown as OptionProbe;
}

function childrenOf(
  model: WaterfallModel,
  slot: number,
  props: WaterfallChartProps = PROPS,
): RenderNode[] {
  const render = optionOf(model, props).series?.[0]?.renderItem;
  if (render === undefined) throw new Error("renderItem missing");
  return model.steps.flatMap(
    (_, dataIndex) => render({ dataIndex }, api(slot))?.children ?? [],
  );
}

function count(
  model: WaterfallModel,
  type: string,
  slot = 10_000,
  props: WaterfallChartProps = PROPS,
): number {
  return childrenOf(model, slot, props).filter((node) => node.type === type)
    .length;
}

describe("toWaterfallOption invariants", () => {
  it("draws exactly one bar per step", () => {
    fc.assert(
      fc.property(modelArb, (model) => {
        expect(count(model, "rect")).toBe(model.steps.length);
      }),
      { numRuns: 100 },
    );
  });

  it("draws one datum per step, each an [x, start, end] triple", () => {
    fc.assert(
      fc.property(modelArb, (model) => {
        const data = optionOf(model).series?.[0]?.data ?? [];

        expect(data).toHaveLength(model.steps.length);
        for (const datum of data) expect(datum).toHaveLength(3);
      }),
      { numRuns: 100 },
    );
  });

  it("draws one connector per gap when on, and none when off", () => {
    fc.assert(
      fc.property(modelArb, (model) => {
        const on = count(model, "line");
        const off = count(model, "line", 10_000, {
          ...PROPS,
          connectors: false,
        });

        expect(on).toBe(Math.max(0, model.steps.length - 1));
        expect(off).toBe(0);
      }),
      { numRuns: 100 },
    );
  });

  it("labels every bar or none, never a subset", () => {
    fc.assert(
      fc.property(modelArb, (model) => {
        const wide = count(model, "text");
        const narrow = count(model, "text", 0);

        expect(wide).toBe(model.steps.length);
        expect(narrow).toBe(0);
      }),
      { numRuns: 100 },
    );
  });

  it("leaves the axis floor alone while every bar rises", () => {
    fc.assert(
      fc.property(risingModelArb, (model) => {
        if (model.steps.length === 0) return;

        expect(optionOf(model).yAxis?.min).toBeUndefined();
      }),
      { numRuns: 100 },
    );
  });
});
