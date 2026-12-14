import { readFileSync, writeFileSync } from "node:fs";

/**
 * The 1-based line and column of `offset` in `source`, as the compiler
 * reports a page error.
 */
function positionOf(
  source: string,
  offset: number,
): { line: number; column: number } {
  if (offset < 0)
    throw new Error(`offset ${offset} is not a match in the page source`);
  const before = source.slice(0, offset);
  return {
    line: before.split("\n").length,
    column: offset - before.lastIndexOf("\n"),
  };
}

/**
 * Rewrites the one occurrence of `find` in the page file at `path` and
 * answers where the compiler will report the edit, so a spec breaks a page
 * without pinning a line that any other edit to that page would shift.
 * `reportedOffset` picks the offset the error names when it is not the
 * replaced text's own start — a fence's opening line, an expression's `$`.
 *
 * @example
 * const at = breakPageSource(pageFile, "## {x}", "## {y}", (_s, at) => at + 3);
 * // → { line: 32, column: 4 }
 */
export function breakPageSource(
  path: string,
  find: string,
  replace: string,
  reportedOffset: (source: string, at: number) => number = (_source, at) => at,
): { line: number; column: number } {
  const source = readFileSync(path, "utf8");
  const at = source.indexOf(find);
  const reported = positionOf(source, reportedOffset(source, at));
  writeFileSync(path, source.replace(find, replace));
  return reported;
}
