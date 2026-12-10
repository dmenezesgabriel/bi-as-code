import { describe, expect, it } from "vitest";
import fc from "fast-check";
import type { Row } from "../../data/types";
import { toSankey } from "./to-sankey";

/**
 * The flow projection's invariants, not one example: the links are exactly
 * the retained rows as source → target in query order, the node list is the
 * first-appearance sequence of their endpoints (each row's source before its
 * target), one entry per distinct name, and every link addresses two nodes
 * that exist. The generators mix nullish endpoints, negative and
 * non-numeric measures and repeated names on purpose.
 */

type GenRow = {
  channel: string | number | null;
  stage: string | number | null;
  measure: number | string | boolean | null | undefined;
};

const rowArb: fc.Arbitrary<GenRow> = fc.record({
  channel: fc.oneof(
    fc.stringMatching(/^[a-z]{1,3}$/),
    fc.integer({ min: -2, max: 2 }),
    fc.constant(null),
  ),
  stage: fc.oneof(
    fc.stringMatching(/^[a-z]{1,3}$/),
    fc.integer({ min: -2, max: 2 }),
    fc.constant(null),
  ),
  measure: fc.oneof(
    fc.integer({ min: -5, max: 20 }),
    fc.stringMatching(/^\d{1,2}$/),
    fc.constantFrom("many", "", " "),
    fc.constantFrom(true, false, null, undefined),
  ),
});

const SPEC = { source: "channel", target: "stage", value: "measure" };

const toRow = (row: GenRow): Row => ({ ...row });

function asNumber(measure: GenRow["measure"]): number {
  if (typeof measure === "number") return measure;
  if (typeof measure === "string" && measure.trim() !== "") {
    return Number(measure);
  }
  return Number.NaN;
}

function isRetained(row: GenRow): boolean {
  if (row.channel === null || row.stage === null) return false;
  const numeric = asNumber(row.measure);
  return Number.isFinite(numeric) && numeric >= 0;
}

function retainedRows(rows: readonly GenRow[]): readonly GenRow[] {
  return rows.filter(isRetained);
}

describe("toSankey invariants", () => {
  it("keeps exactly the retained rows as links, in query order", () => {
    fc.assert(
      fc.property(fc.array(rowArb), (rows) => {
        // Arrange
        const expected = retainedRows(rows).map((row) => ({
          source: String(row.channel),
          target: String(row.stage),
          value: asNumber(row.measure),
        }));

        // Act
        const model = toSankey(rows.map(toRow), SPEC);

        // Assert
        expect(model.links).toEqual(expected);
      }),
    );
  });

  it("registers every endpoint once, in first-appearance order", () => {
    fc.assert(
      fc.property(fc.array(rowArb), (rows) => {
        // Arrange
        const expected: string[] = [];
        const seen = new Set<string>();
        for (const row of retainedRows(rows)) {
          for (const name of [String(row.channel), String(row.stage)]) {
            if (seen.has(name)) continue;
            seen.add(name);
            expected.push(name);
          }
        }

        // Act
        const model = toSankey(rows.map(toRow), SPEC);

        // Assert
        expect(model.nodes).toEqual(expected);
        expect(new Set(model.nodes).size).toBe(model.nodes.length);
      }),
    );
  });

  it("addresses only nodes that exist", () => {
    fc.assert(
      fc.property(fc.array(rowArb), (rows) => {
        // Act
        const model = toSankey(rows.map(toRow), SPEC);
        const nodes = new Set(model.nodes);

        // Assert
        for (const link of model.links) {
          expect(nodes.has(link.source)).toBe(true);
          expect(nodes.has(link.target)).toBe(true);
        }
      }),
    );
  });

  it("carries no node that no link touches", () => {
    fc.assert(
      fc.property(fc.array(rowArb), (rows) => {
        // Act
        const model = toSankey(rows.map(toRow), SPEC);
        const endpoints = new Set(
          model.links.flatMap((link) => [link.source, link.target]),
        );

        // Assert
        for (const node of model.nodes) expect(endpoints.has(node)).toBe(true);
      }),
    );
  });
});
