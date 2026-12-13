import { describe, expect, it } from "vitest";
import type { QueryResult } from "../../pages/types";
import { resolveReferences } from "./use-chart-references";
import type { ChartReferenceLineSpec, ChartReferenceSpec } from "./types";

const TARGETS: QueryResult = {
  status: "success",
  rows: [
    { target: 1200, name: "Plan" },
    { target: 1500, name: "Stretch" },
  ],
};

function lineAt(specs: readonly ChartReferenceSpec[], index = 0) {
  return specs[index] as ChartReferenceLineSpec;
}

describe("resolveReferences", () => {
  it("passes static references through in author order", () => {
    const specs: readonly ChartReferenceSpec[] = [
      { kind: "line", y: 1200, label: "Plan" },
      { kind: "area", yMin: 900 },
    ];

    expect(resolveReferences(specs, {})).toEqual({
      references: specs,
      pending: false,
    });
  });

  it("turns one row of the named fence into one reference", () => {
    const specs: readonly ChartReferenceSpec[] = [
      { kind: "line", source: "targets", y: "target", label: "name" },
    ];

    const resolved = resolveReferences(specs, { targets: TARGETS });

    expect(resolved.error).toBeUndefined();
    expect(resolved.references).toHaveLength(2);
    expect(lineAt(resolved.references)).toMatchObject({
      kind: "line",
      y: 1200,
      label: "Plan",
    });
    expect(lineAt(resolved.references, 1)).toMatchObject({
      kind: "line",
      y: 1500,
      label: "Stretch",
    });
  });

  it("keeps a static reference between two dynamic ones in order", () => {
    const specs: readonly ChartReferenceSpec[] = [
      { kind: "line", source: "targets", y: "target" },
      { kind: "line", y: 5 },
      { kind: "line", source: "targets", y: "target" },
    ];

    const resolved = resolveReferences(specs, { targets: TARGETS });

    expect(resolved.references.map((spec) => spec.kind)).toEqual([
      "line",
      "line",
      "line",
      "line",
      "line",
    ]);
    expect(lineAt(resolved.references, 2).y).toBe(5);
  });

  it("resolves an area's bounds and a point's coordinate from columns", () => {
    const rows: QueryResult = {
      status: "success",
      rows: [
        { lo: 900, hi: 1100, day: "2026-08-17", peak: 1350, tag: "Launch" },
      ],
    };

    const resolved = resolveReferences(
      [
        { kind: "area", source: "rows", yMin: "lo", yMax: "hi" },
        { kind: "point", source: "rows", x: "day", y: "peak", label: "tag" },
      ],
      { rows },
    );

    expect(resolved.error).toBeUndefined();
    expect(resolved.references).toEqual([
      { kind: "area", yMin: 900, yMax: 1100 },
      { kind: "point", x: "2026-08-17", y: 1350, label: "Launch" },
    ]);
  });

  it("caps a fence at 100 references", () => {
    const many: QueryResult = {
      status: "success",
      rows: Array.from({ length: 250 }, (_, index) => ({ target: index })),
    };

    const resolved = resolveReferences(
      [{ kind: "line", source: "targets", y: "target" }],
      { targets: many },
    );

    expect(resolved.references).toHaveLength(100);
  });

  it("draws nothing for a fence with no rows", () => {
    const resolved = resolveReferences(
      [{ kind: "line", source: "targets", y: "target" }],
      { targets: { status: "success", rows: [] } },
    );

    expect(resolved).toEqual({ references: [], pending: false });
  });

  it("waits for a source that is still loading", () => {
    const resolved = resolveReferences(
      [{ kind: "line", source: "targets", y: "target" }],
      { targets: { status: "loading" } },
    );

    expect(resolved.pending).toBe(true);
    expect(resolved.error).toBeUndefined();
  });

  it("names a source fence that does not exist", () => {
    const resolved = resolveReferences(
      [{ kind: "line", source: "nowhere", y: "target" }],
      {},
    );

    expect(resolved.error?.message).toBe(
      'data="nowhere": no sql fence on this page declares this name',
    );
  });

  it("surfaces a failed source by its own message", () => {
    const resolved = resolveReferences(
      [{ kind: "line", source: "targets", y: "target" }],
      { targets: { status: "error", message: "Binder Error: no such table" } },
    );

    expect(resolved.error?.message).toBe(
      'data="targets": Binder Error: no such table',
    );
  });

  it("names a missing column and the columns the fence returns", () => {
    const resolved = resolveReferences(
      [{ kind: "line", source: "targets", y: "goal" }],
      { targets: TARGETS },
    );

    expect(resolved.error?.message).toBe(
      'data="targets": no column "goal" in its rows, expected one of target, name',
    );
  });

  it("rejects a literal value where a column name belongs", () => {
    const resolved = resolveReferences(
      [{ kind: "line", source: "targets", y: 1200 }],
      { targets: TARGETS },
    );

    expect(resolved.error?.message).toBe(
      'data="targets": y must name a column of its rows, expected a string, got 1200',
    );
  });

  it("passes an authored collector error through to the alert face", () => {
    const error = new Error("only accepts <ReferenceLine> children");

    expect(resolveReferences(error, {})).toEqual({
      references: [],
      error,
      pending: false,
    });
  });

  it("returns nothing for no references", () => {
    expect(resolveReferences(undefined, {})).toEqual({
      references: [],
      pending: false,
    });
  });
});
