import { describe, expect, it } from "vitest";
import fc from "fast-check";
import {
  selectAllValues,
  singleSelectValue,
  toSelectionArray,
} from "./select-value";

/**
 * Select All must never drop a held value. These properties state that
 * contract over any current selection and any additions, so the deduping
 * order and the "a cleared value seeds nothing" rule cannot regress quietly.
 */

const selectValue = fc.option(fc.oneof(fc.string(), fc.array(fc.string())), {
  nil: undefined,
});

describe("selectAllValues invariants", () => {
  it("holds exactly the distinct union of the current value and the additions", () => {
    fc.assert(
      fc.property(selectValue, fc.array(fc.string()), (current, values) => {
        const expected = new Set([...toSelectionArray(current), ...values]);

        const result = selectAllValues(current, values);

        expect(new Set(result)).toEqual(expected);
        expect(result).toHaveLength(expected.size);
      }),
    );
  });

  it("keeps the current selection first, in its own order", () => {
    fc.assert(
      fc.property(selectValue, fc.array(fc.string()), (current, values) => {
        const distinctCurrent = [...new Set(toSelectionArray(current))];

        const result = selectAllValues(current, values);

        expect(result.slice(0, distinctCurrent.length)).toEqual(
          distinctCurrent,
        );
      }),
    );
  });

  it("appends the new values in the order they arrive", () => {
    fc.assert(
      fc.property(
        fc.array(fc.string()),
        fc.array(fc.string()),
        (current, values) => {
          const held = [...new Set(current)];
          const added = [
            ...new Set(values.filter((value) => !held.includes(value))),
          ];

          const result = selectAllValues(current, values);

          expect(result.slice(held.length)).toEqual(added);
        },
      ),
    );
  });

  it("is idempotent, and no additions leaves the distinct current selection", () => {
    fc.assert(
      fc.property(selectValue, fc.array(fc.string()), (current, values) => {
        const once = selectAllValues(current, values);

        expect(selectAllValues(once, values)).toEqual(once);
        expect(selectAllValues(current, [])).toEqual([
          ...new Set(toSelectionArray(current)),
        ]);
      }),
    );
  });
});

describe("singleSelectValue", () => {
  it("shows any non-empty string and nothing for an empty one", () => {
    fc.assert(
      fc.property(fc.string(), (value) => {
        expect(singleSelectValue(value)).toBe(value === "" ? null : value);
      }),
    );
  });

  it("shows nothing for a list-shaped value or an absent one", () => {
    fc.assert(
      fc.property(fc.array(fc.string()), (values) => {
        expect(singleSelectValue(values)).toBeNull();
      }),
    );
    expect(singleSelectValue(undefined)).toBeNull();
  });
});
