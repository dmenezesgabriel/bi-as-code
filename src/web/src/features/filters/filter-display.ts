import type { SelectionClause } from "../crossfilter/types";

/**
 * The reader-facing form of one filter value: a list in its own order,
 * a boolean as the switch's face, a date as the local day the reader
 * picked, and a cleared value as nothing at all.
 *
 * @example
 * formatFilterValue(["Direct", "Marketplace"]); // "Direct, Marketplace"
 * formatFilterValue(true); // "On"
 */
export function formatFilterValue(value: unknown): string {
  if (value === undefined || value === null) return "";
  if (Array.isArray(value)) {
    return value
      .map(formatFilterValue)
      .filter((part) => part !== "")
      .join(", ");
  }
  if (typeof value === "boolean") return value ? "On" : "Off";
  if (value instanceof Date) return localDay(value);
  return String(value);
}

/**
 * The reader-facing form of one selection clause, named by its field and
 * value — a chart click reads `region = West`, a brush `amount 38–39.6`,
 * a legend toggle `region in (South, West)`. A clause that filters nothing
 * reads as no text at all.
 *
 * @example
 * describeClause(clausePoint("region", "West", options)); // "region = West"
 */
export function describeClause(clause: SelectionClause): string {
  const field = clause.fields[0];
  if (field === undefined || clause.predicate === null) return "";
  if (clause.meta?.type === "list") {
    return `${field} in (${formatFilterValue(clause.value)})`;
  }
  if (clause.meta?.type === "interval")
    return describeInterval(field, clause.value);
  if (clause.meta?.type === "match") {
    return `${field} matches "${formatFilterValue(clause.value)}"`;
  }
  return `${field} = ${formatFilterValue(clause.value)}`;
}

/** A closed extent names both bounds, a half-set one names the bound it holds. */
function describeInterval(field: string, extent: unknown): string {
  const [lo, hi] = Array.isArray(extent) ? extent : [];
  if (lo !== undefined && hi !== undefined) {
    return `${field} ${formatFilterValue(lo)}–${formatFilterValue(hi)}`;
  }
  if (lo !== undefined) return `${field} ≥ ${formatFilterValue(lo)}`;
  if (hi !== undefined) return `${field} ≤ ${formatFilterValue(hi)}`;
  return field;
}

/** `YYYY-MM-DD` from the local calendar fields, never a UTC shift of them. */
function localDay(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}
