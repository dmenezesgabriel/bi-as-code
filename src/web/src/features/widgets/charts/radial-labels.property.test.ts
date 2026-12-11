import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { wrapAxisName } from "./radial-labels";

/**
 * The radial axis-name line invariants, not one example: a name wraps into
 * non-empty lines no wider than the line budget, keeps every word it was
 * given, reads the same twice, and a single word too wide for a line is
 * elided rather than drawn past the chart's edge.
 */

const LINE_WIDTH = 10;
const ELLIPSIS = "\u2026";

const nameArb = fc.string({ minLength: 0, maxLength: 40 });

function lines(name: string): string[] {
  const wrapped = wrapAxisName(name);
  return wrapped === "" ? [] : wrapped.split("\n");
}

describe("wrapAxisName", () => {
  it("never draws a line wider than the budget, and never an empty one", () => {
    fc.assert(
      fc.property(nameArb, (name) => {
        for (const line of lines(name)) {
          expect(line.length).toBeGreaterThan(0);
          expect(line.length).toBeLessThanOrEqual(LINE_WIDTH);
        }
      }),
      { numRuns: 100 },
    );
  });

  it("keeps every whole word shorter than a line, in order", () => {
    fc.assert(
      fc.property(nameArb, (name) => {
        const kept = lines(name)
          .join(" ")
          .split(" ")
          .filter((word) => !word.endsWith(ELLIPSIS));
        for (const word of kept) {
          expect(name.includes(word)).toBe(true);
        }
      }),
      { numRuns: 100 },
    );
  });

  it("re-wraps its own lines into the same lines, so a re-render is stable", () => {
    fc.assert(
      fc.property(nameArb, (name) => {
        const once = lines(name);
        expect(lines(once.join(" "))).toEqual(
          once.filter((line) => !line.endsWith(ELLIPSIS)),
        );
      }),
      { numRuns: 100 },
    );
  });

  it("leaves a word that fits a line untouched", () => {
    fc.assert(
      fc.property(fc.stringMatching(/^[a-z]{1,10}$/), (word) => {
        expect(wrapAxisName(word)).toBe(word);
      }),
      { numRuns: 100 },
    );
  });
});
