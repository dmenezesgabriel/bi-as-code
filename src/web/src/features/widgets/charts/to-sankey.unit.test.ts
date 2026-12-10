import { describe, expect, it } from "vitest";
import { ColumnError } from "../value/types";
import type { Row } from "../../data/types";
import { toSankey } from "./to-sankey";

const SPEC = { source: "channel", target: "stage", value: "sessions" };

const ROWS: readonly Row[] = [
  { channel: "Direct", stage: "Visit", sessions: 120 },
  { channel: "Marketplace", stage: "Visit", sessions: 80 },
  { channel: "Direct", stage: "Purchase", sessions: 40 },
];

describe("toSankey", () => {
  it("collects nodes in first-appearance order, each row's source before its target", () => {
    const model = toSankey(ROWS, SPEC);

    expect(model.nodes).toEqual(["Direct", "Visit", "Marketplace", "Purchase"]);
  });

  it("keeps one link per row in query order", () => {
    const model = toSankey(ROWS, SPEC);

    expect(model.links).toEqual([
      { source: "Direct", target: "Visit", value: 120 },
      { source: "Marketplace", target: "Visit", value: 80 },
      { source: "Direct", target: "Purchase", value: 40 },
    ]);
  });

  it("passes duplicate source/target pairs through as separate links", () => {
    const model = toSankey(
      [
        { channel: "Direct", stage: "Visit", sessions: 2 },
        { channel: "Direct", stage: "Visit", sessions: 3 },
      ],
      SPEC,
    );

    expect(model.links.map((link) => link.value)).toEqual([2, 3]);
    expect(model.nodes).toEqual(["Direct", "Visit"]);
  });

  it("stringifies numeric and date cells for both endpoints", () => {
    const day = new Date(Date.UTC(2026, 0, 1));
    const model = toSankey([{ channel: 2026, stage: day, sessions: 1 }], SPEC);

    expect(model.nodes).toEqual(["2026", String(day)]);
    expect(model.links).toEqual([
      { source: "2026", target: String(day), value: 1 },
    ]);
  });

  it("coerces a numeric string measure", () => {
    const model = toSankey(
      [{ channel: "Direct", stage: "Visit", sessions: "12" }],
      SPEC,
    );

    expect(model.links).toEqual([
      { source: "Direct", target: "Visit", value: 12 },
    ]);
  });

  it("drops a row with a null or undefined source or target, registering no node", () => {
    const model = toSankey(
      [
        { channel: null, stage: "Visit", sessions: 1 },
        { channel: "Direct", stage: undefined, sessions: 2 },
        { channel: "Orphan", sessions: 3 },
        { channel: "Direct", stage: "Visit", sessions: 4 },
      ],
      SPEC,
    );

    expect(model.links).toEqual([
      { source: "Direct", target: "Visit", value: 4 },
    ]);
    expect(model.nodes).toEqual(["Direct", "Visit"]);
  });

  it("drops a measure that is null, non-numeric, infinite or negative", () => {
    const model = toSankey(
      [
        { channel: "Null", stage: "Visit", sessions: null },
        { channel: "Text", stage: "Visit", sessions: "many" },
        { channel: "Flag", stage: "Visit", sessions: true },
        { channel: "Infinite", stage: "Visit", sessions: Infinity },
        { channel: "Nan", stage: "Visit", sessions: Number.NaN },
        { channel: "Refund", stage: "Visit", sessions: -5 },
        { channel: "Kept", stage: "Visit", sessions: 0 },
      ],
      SPEC,
    );

    expect(model.links).toEqual([
      { source: "Kept", target: "Visit", value: 0 },
    ]);
    expect(model.nodes).toEqual(["Kept", "Visit"]);
  });

  it("returns an empty model for no rows", () => {
    expect(toSankey([], SPEC)).toEqual({ nodes: [], links: [] });
  });

  it("returns an empty model when every row is dropped", () => {
    const model = toSankey(
      [
        { channel: null, stage: "Visit", sessions: 1 },
        { channel: "Direct", stage: "Visit", sessions: -1 },
      ],
      SPEC,
    );

    expect(model).toEqual({ nodes: [], links: [] });
  });

  it("names a missing source column and lists the available ones", () => {
    const project = (): unknown =>
      toSankey([{ channel: "Direct", stage: "Visit", sessions: 1 }], {
        source: "region",
        target: "stage",
        value: "sessions",
      });

    expect(project).toThrow(ColumnError);
    expect(project).toThrow(/column "region".*available: channel, stage/);
  });

  it("names a missing target column", () => {
    expect(() =>
      toSankey([{ channel: "Direct", stage: "Visit", sessions: 1 }], {
        source: "channel",
        target: "milestone",
        value: "sessions",
      }),
    ).toThrow(/column "milestone"/);
  });

  it("names a missing measure column", () => {
    expect(() =>
      toSankey([{ channel: "Direct", stage: "Visit", sessions: 1 }], {
        source: "channel",
        target: "stage",
        value: "clicks",
      }),
    ).toThrow(/column "clicks"/);
  });
});
