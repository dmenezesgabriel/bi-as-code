import type { Row } from "../../data/types";
import { assertColumns, toY } from "./to-series";
import type { MapAreaModel, MapAreaSpec, MapRegion } from "./types";

/**
 * Projects result rows into the choropleth model: one region per row whose
 * `id` cell names a feature of the page's shape document and whose `value`
 * cell is a number. `id` and `value` name result columns; a miss throws
 * `ColumnError` naming it and listing the available ones. An id no feature
 * names is not a region — it has no shape to fill — so the row drops rather
 * than widening the strip to a value nothing paints. A region returned twice
 * keeps its last row, and the order is the fence's own, so a `order by`
 * survives into the paint order.
 *
 * @example
 * toMapArea(rows, { id: "country", value: "revenue" }, names)
 * // { kind: "area", regions: [{ id: "Brazil", value: 1200 }], min: 1200, max: 1200 }
 */
export function toMapArea(
  rows: readonly Row[],
  spec: MapAreaSpec,
  featureNames: ReadonlySet<string>,
): MapAreaModel {
  if (rows.length === 0) return emptyArea();
  assertColumns(rows[0] ?? {}, spec.id, [spec.value]);
  const byRegion = keptRegions(rows, spec, featureNames);
  if (byRegion.size === 0) return emptyArea();
  const regions = [...byRegion].map(([id, value]): MapRegion => ({
    id,
    value,
  }));
  const values = regions.map((region) => region.value);
  return {
    kind: "area",
    regions,
    min: Math.min(...values),
    max: Math.max(...values),
  };
}

function emptyArea(): MapAreaModel {
  return { kind: "area", regions: [], min: 0, max: 0 };
}

/** The region → value map, the last row of a repeated region winning. */
function keptRegions(
  rows: readonly Row[],
  spec: MapAreaSpec,
  featureNames: ReadonlySet<string>,
): Map<string, number> {
  const byRegion = new Map<string, number>();
  for (const row of rows) {
    const id = regionName(row[spec.id]);
    if (id === null || !featureNames.has(id)) continue;
    const value = toY(row[spec.value]);
    if (value === null) continue;
    byRegion.set(id, value);
  }
  return byRegion;
}

/** A row's region name, or null for a cell that names nothing. */
function regionName(cell: unknown): string | null {
  if (cell === null || cell === undefined || cell === "") return null;
  if (typeof cell === "string") return cell;
  if (typeof cell === "number" || typeof cell === "bigint") {
    return String(cell);
  }
  return null;
}
