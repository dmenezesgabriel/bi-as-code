import type { SelectValue } from "./types";

/**
 * `SelectValue | undefined` → a pressed-value list; `undefined`, `""` and
 * `[]` all mean "nothing selected".
 *
 * @example
 * toSelectionArray("West"); // ["West"]
 * toSelectionArray(["West", "North"]); // ["West", "North"]
 */
export function toSelectionArray(raw: SelectValue | undefined): string[] {
  if (raw === undefined || typeof raw === "string") return raw ? [raw] : [];
  return [...raw];
}

/**
 * Adds `values` to the held selection instead of replacing it: the result is
 * the distinct union, the held entries first in their own order, so Select
 * All never drops a pick the reader already made.
 *
 * @example
 * selectAllValues(["West"], ["North", "West"]); // ["West", "North"]
 */
export function selectAllValues(
  current: SelectValue | undefined,
  values: readonly string[],
): string[] {
  return [...new Set([...toSelectionArray(current), ...values])];
}

/**
 * The single-select field's held value: the bare string a single filter
 * holds, or null for "none" — an array (a multi value seen before the
 * filter normalizes it) and `""` both show no selection.
 *
 * @example
 * singleSelectValue("West"); // "West"
 * singleSelectValue(""); // null
 */
export function singleSelectValue(raw: SelectValue | undefined): string | null {
  if (typeof raw !== "string") return null;
  return raw === "" ? null : raw;
}
