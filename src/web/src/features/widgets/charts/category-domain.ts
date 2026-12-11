/**
 * One ordered category domain: `String(cell)` key → index, plus the raw
 * cells. Every chart with a category axis (a heatmap's x and y, a radial
 * chart's angle) registers cells here, so first-appearance order is decided
 * once and the fence's `order by` stays the only sort.
 */
export interface CategoryDomain {
  readonly index: Map<string, number>;
  readonly values: unknown[];
}

/** A domain with nothing registered yet. */
export function emptyCategoryDomain(): CategoryDomain {
  return { index: new Map(), values: [] };
}

/**
 * One cell's position, appending the cell on first appearance. Keying on
 * `String(cell)` means a numeric `1` and a string `"1"` share one entry —
 * evidence's key, and what keeps an axis from splitting a category in two.
 *
 * @example
 * const domain = emptyCategoryDomain();
 * domainIndex(domain, "North") // 0
 * domainIndex(domain, "North") // 0, not appended twice
 */
export function domainIndex(domain: CategoryDomain, value: unknown): number {
  const key = String(value);
  const existing = domain.index.get(key);
  if (existing !== undefined) return existing;
  domain.index.set(key, domain.values.length);
  domain.values.push(value);
  return domain.values.length - 1;
}
