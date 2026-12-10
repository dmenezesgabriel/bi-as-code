import type { Row } from "../../data/types";
import { assertColumns } from "./to-series";
import { retainMeasure } from "./to-category-shares";
import type { SankeyLink, SankeyModel, SankeySpec } from "./types";

/**
 * Projects result rows into the flow graph a sankey draws — the client-side
 * counterpart of evidence's `build-sankey-chart-sql` aggregation, which our
 * fence already spells in SQL. `source`/`target`/`value` name result columns
 * — a miss throws `ColumnError` naming it and listing the available ones.
 *
 * Nodes are the distinct `String(cell)` names of the retained rows' source
 * and target cells, in first-appearance order with each row's source
 * registered before its target; links keep one entry per retained row in the
 * query's order. A row with a null source or target, or whose measure is not
 * a finite non-negative number, is dropped: a flow with no end has no edge
 * to draw, and a negative flow has no width. Duplicate source/target pairs
 * pass through as separate links — the fence's `group by` owns aggregation.
 *
 * @example
 * toSankey(rows, { source: "channel", target: "stage", value: "sessions" })
 * // { nodes: ["Direct", "Visit", "Marketplace", "Purchase"],
 * //   links: [{ source: "Direct", target: "Visit", value: 120 }, …] }
 */
export function toSankey(rows: readonly Row[], spec: SankeySpec): SankeyModel {
  if (rows.length === 0) return { nodes: [], links: [] };
  assertColumns(rows[0] ?? {}, spec.source, [spec.target, spec.value]);
  const nodes: string[] = [];
  const registered = new Set<string>();
  const links: SankeyLink[] = [];
  for (const row of rows) {
    const link = toLink(row, spec);
    if (link === undefined) continue;
    links.push(link);
    registerNode(nodes, registered, link.source);
    registerNode(nodes, registered, link.target);
  }
  return { nodes, links };
}

/**
 * One row → one flow. Endpoint names are stringified here, because that is
 * the identity both the node list and a `seriesColors` key use.
 */
function toLink(row: Row, spec: SankeySpec): SankeyLink | undefined {
  const source = row[spec.source];
  const target = row[spec.target];
  const value = retainMeasure([source, target], row[spec.value]);
  if (value === undefined) return undefined;
  return { source: String(source), target: String(target), value };
}

/** Appends a name to the node list the first time it appears. */
function registerNode(
  nodes: string[],
  registered: Set<string>,
  name: string,
): void {
  if (registered.has(name)) return;
  registered.add(name);
  nodes.push(name);
}
