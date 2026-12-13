import { describe, expect, it } from "vitest";
import { collectChartReferences } from "./collect-chart-references";
import { ReferenceArea, ReferenceLine, ReferencePoint } from "./reference-tags";

function Other(_props: { readonly id?: string }) {
  return null;
}

/** The message of a collector failure, or a thrown expectation. */
function failure(
  children: Parameters<typeof collectChartReferences>[0],
): string {
  const collected = collectChartReferences(children);
  if (!(collected instanceof Error)) {
    throw new Error(`expected a failure, got ${JSON.stringify(collected)}`);
  }
  return collected.message;
}

describe("collectChartReferences", () => {
  it("returns one spec per carrier, skipping whitespace-only text", () => {
    const children = [
      "\n  ",
      <ReferenceLine key="a" y={1200} label="Plan" />,
      " ",
      <ReferenceArea key="b" yMin={900} yMax={1100} label="Band" />,
      <ReferencePoint key="c" x="2026-08-17" y={1350} label="Launch" />,
    ];

    const specs = collectChartReferences(children);

    expect(specs).toEqual([
      { kind: "line", y: 1200, label: "Plan" },
      { kind: "area", yMin: 900, yMax: 1100, label: "Band" },
      { kind: "point", x: "2026-08-17", y: 1350, label: "Launch" },
    ]);
  });

  it("returns no specs for no children", () => {
    expect(collectChartReferences(undefined)).toEqual([]);
  });

  it("rejects a foreign child", () => {
    expect(failure([<Other key="a" id="a" />])).toBe(
      "only accepts <ReferenceLine>, <ReferenceArea> or <ReferencePoint> children",
    );
  });

  it("rejects a line that names no coordinate", () => {
    expect(failure([<ReferenceLine key="a" label="Nowhere" />])).toBe(
      "<ReferenceLine> needs exactly one of y, x, or all four of x1, y1, x2, y2",
    );
  });

  it("accepts a y line, an x line and a sloped line", () => {
    expect(collectChartReferences([<ReferenceLine key="a" y={5} />])).toEqual([
      { kind: "line", y: 5 },
    ]);
    expect(collectChartReferences([<ReferenceLine key="a" x="W1" />])).toEqual([
      { kind: "line", x: "W1" },
    ]);
    expect(
      collectChartReferences([
        <ReferenceLine key="a" x1={1} y1={2} x2={3} y2={4} />,
      ]),
    ).toEqual([{ kind: "line", x1: 1, y1: 2, x2: 3, y2: 4 }]);
  });

  it("rejects a partial slope and a line naming two coordinates", () => {
    expect(failure([<ReferenceLine key="a" x1={1} y1={2} x2={3} />])).toBe(
      "<ReferenceLine> needs exactly one of y, x, or all four of x1, y1, x2, y2",
    );
    expect(failure([<ReferenceLine key="a" y={5} x="W1" />])).toBe(
      "<ReferenceLine> needs exactly one of y, x, or all four of x1, y1, x2, y2",
    );
  });

  it('accepts axis="y2" only with the second-axis flag', () => {
    const children = [<ReferenceLine key="a" y={5} axis="y2" />];

    expect(failure(children)).toBe(
      '<ReferenceLine axis="y2"> only draws on <ComboChart>',
    );
    expect(collectChartReferences(children, { secondAxis: true })).toEqual([
      { kind: "line", y: 5, axis: "y2" },
    ]);
  });

  it("rejects a point missing a coordinate", () => {
    expect(failure([<ReferencePoint key="a" x="W1" />])).toBe(
      "<ReferencePoint> needs both x and y",
    );
  });

  it("rejects an area that names no bound", () => {
    expect(failure([<ReferenceArea key="a" label="Everything" />])).toBe(
      "<ReferenceArea> needs at least one of xMin, xMax, yMin, yMax",
    );
  });

  it("accepts an area with a single bound", () => {
    expect(
      collectChartReferences([<ReferenceArea key="a" yMin={0} />]),
    ).toEqual([{ kind: "area", yMin: 0 }]);
  });

  it("keeps a data fence as source so the columns can be resolved later", () => {
    expect(
      collectChartReferences([
        <ReferenceLine key="a" data="targets" y="target" label="name" />,
      ]),
    ).toEqual([
      { kind: "line", source: "targets", y: "target", label: "name" },
    ]);
  });

  it("carries every style prop through", () => {
    expect(
      collectChartReferences([
        <ReferenceLine
          key="a"
          y={5}
          label="Plan"
          fmt="usd0"
          color="#f00"
          style="dotted"
          hideValue
        />,
      ]),
    ).toEqual([
      {
        kind: "line",
        y: 5,
        label: "Plan",
        fmt: "usd0",
        color: "#f00",
        style: "dotted",
        hideValue: true,
      },
    ]);
  });
});
