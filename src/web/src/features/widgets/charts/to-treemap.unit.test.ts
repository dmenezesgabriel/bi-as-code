import { describe, expect, it } from "vitest";
import { ColumnError } from "../value/types";
import type { Row } from "../../data/types";
import { toTreemap } from "./to-treemap";

const GROUPED = {
  category: "stage",
  value: "sessions",
  group: "channel",
} as const;
const FLAT = { category: "stage", value: "sessions" } as const;

const ROWS: readonly Row[] = [
  { channel: "Direct", stage: "Visit", sessions: 120 },
  { channel: "Marketplace", stage: "Visit", sessions: 80 },
  { channel: "Direct", stage: "Checkout", sessions: 30 },
  { channel: "Marketplace", stage: "Checkout", sessions: 50 },
  { channel: "Direct", stage: "Purchase", sessions: 10 },
];

describe("toTreemap", () => {
  it("groups in first-appearance order with each parent sized by its children", () => {
    // Arrange — Direct appears at rows 0, 2, 4; Marketplace at 1, 3.

    // Act
    const model = toTreemap(ROWS, GROUPED);

    // Assert
    expect(model.kind).toBe("grouped");
    if (model.kind !== "grouped") return;
    expect(model.groups).toEqual([
      {
        name: "Direct",
        value: 160,
        children: [
          { name: "Visit", category: "Visit", value: 120 },
          { name: "Checkout", category: "Checkout", value: 30 },
          { name: "Purchase", category: "Purchase", value: 10 },
        ],
      },
      {
        name: "Marketplace",
        value: 130,
        children: [
          { name: "Visit", category: "Visit", value: 80 },
          { name: "Checkout", category: "Checkout", value: 50 },
        ],
      },
    ]);
    expect(model.total).toBe(290);
  });

  it("draws one flat level in query order when no group is bound", () => {
    const model = toTreemap(ROWS, FLAT);

    expect(model.kind).toBe("flat");
    if (model.kind !== "flat") return;
    expect(model.leaves.map((leaf) => leaf.name)).toEqual([
      "Visit",
      "Visit",
      "Checkout",
      "Checkout",
      "Purchase",
    ]);
    expect(model.total).toBe(290);
  });

  it("keeps a raw category cell for the leaf name", () => {
    const model = toTreemap(
      [
        { stage: 2026, sessions: 2 },
        { stage: new Date(Date.UTC(2026, 0, 1)), sessions: 5 },
      ],
      FLAT,
    );

    if (model.kind !== "flat") throw new Error("expected a flat model");
    expect(model.leaves).toEqual([
      { name: "2026", category: 2026, value: 2 },
      {
        name: String(new Date(Date.UTC(2026, 0, 1))),
        category: new Date(Date.UTC(2026, 0, 1)),
        value: 5,
      },
    ]);
  });

  it("coerces a numeric string measure", () => {
    const model = toTreemap([{ stage: "Visit", sessions: "12" }], FLAT);

    if (model.kind !== "flat") throw new Error("expected a flat model");
    expect(model.leaves).toEqual([
      { name: "Visit", category: "Visit", value: 12 },
    ]);
  });

  it("drops a grouped row with no group cell and leaves its measure out of the total", () => {
    const model = toTreemap(
      [
        { channel: "Direct", stage: "Visit", sessions: 10 },
        { stage: "Orphan", sessions: 99 },
        { channel: null, stage: "Null", sessions: 50 },
      ],
      GROUPED,
    );

    if (model.kind !== "grouped") throw new Error("expected a grouped model");
    expect(model.groups.map((group) => group.name)).toEqual(["Direct"]);
    expect(model.total).toBe(10);
  });

  it("drops a row with a null or undefined category", () => {
    const model = toTreemap(
      [
        { channel: "Direct", stage: null, sessions: 1 },
        { channel: "Direct", sessions: 2 },
        { channel: "Direct", stage: "Visit", sessions: 3 },
      ],
      GROUPED,
    );

    if (model.kind !== "grouped") throw new Error("expected a grouped model");
    expect(model.groups[0]?.children.map((leaf) => leaf.name)).toEqual([
      "Visit",
    ]);
    expect(model.total).toBe(3);
  });

  it("drops a measure that is null, non-numeric, infinite or negative", () => {
    const model = toTreemap(
      [
        { stage: "Null", sessions: null },
        { stage: "Text", sessions: "many" },
        { stage: "Flag", sessions: true },
        { stage: "Infinite", sessions: Infinity },
        { stage: "Nan", sessions: Number.NaN },
        { stage: "Refund", sessions: -5 },
        { stage: "Kept", sessions: 0 },
      ],
      FLAT,
    );

    if (model.kind !== "flat") throw new Error("expected a flat model");
    expect(model.leaves.map((leaf) => leaf.name)).toEqual(["Kept"]);
    expect(model.total).toBe(0);
  });

  it("passes duplicate group/category pairs through as separate leaves", () => {
    // The fence's `group by` owns aggregation; a duplicate pair still sums
    // into its parent exactly once per row.
    const model = toTreemap(
      [
        { channel: "Direct", stage: "Visit", sessions: 2 },
        { channel: "Direct", stage: "Visit", sessions: 3 },
      ],
      GROUPED,
    );

    if (model.kind !== "grouped") throw new Error("expected a grouped model");
    expect(model.groups).toEqual([
      {
        name: "Direct",
        value: 5,
        children: [
          { name: "Visit", category: "Visit", value: 2 },
          { name: "Visit", category: "Visit", value: 3 },
        ],
      },
    ]);
  });

  it("returns the flat empty model for no rows", () => {
    expect(toTreemap([], FLAT)).toEqual({ kind: "flat", leaves: [], total: 0 });
  });

  it("returns the grouped empty model for no rows when group is bound", () => {
    expect(toTreemap([], GROUPED)).toEqual({
      kind: "grouped",
      groups: [],
      total: 0,
    });
  });

  it("returns an empty model when every row is dropped", () => {
    const model = toTreemap(
      [
        { channel: null, stage: "Visit", sessions: 4 },
        { channel: "Direct", stage: "Refund", sessions: -1 },
      ],
      GROUPED,
    );

    expect(model).toEqual({ kind: "grouped", groups: [], total: 0 });
  });

  it("names a missing category column and lists the available ones", () => {
    const project = (): unknown =>
      toTreemap([{ stage: "Visit", sessions: 1 }], {
        category: "region",
        value: "sessions",
      });

    expect(project).toThrow(ColumnError);
    expect(project).toThrow(/column "region".*available: stage, sessions/);
  });

  it("names a missing measure column", () => {
    expect(() =>
      toTreemap([{ stage: "Visit", sessions: 1 }], {
        category: "stage",
        value: "clicks",
      }),
    ).toThrow(/column "clicks"/);
  });

  it("names a missing group column", () => {
    expect(() =>
      toTreemap([{ stage: "Visit", sessions: 1 }], {
        category: "stage",
        value: "sessions",
        group: "channel",
      }),
    ).toThrow(/column "channel"/);
  });
});
