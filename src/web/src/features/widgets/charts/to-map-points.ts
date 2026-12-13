import type { Row } from "../../data/types";
import { assertColumns, toY } from "./to-series";
import type { MapPoint, MapPointsModel, MapPointsSpec } from "./types";

/** The projection's bounds: a coordinate outside them has no place on the shape. */
const LATITUDE_LIMIT = 90;
const LONGITUDE_LIMIT = 180;

/**
 * Projects result rows into the point model: one point per row whose `lat`
 * and `lon` cells are numbers inside the projection's bounds, and — when the
 * page binds `value` — whose value is a number too (an uncoloured point in a
 * coloured layer would read as a missing value). A miss on either coordinate
 * column throws `ColumnError` naming it and listing the available ones; a
 * row that fails the bounds or the measure drops, and the fence's row order
 * is kept.
 *
 * @example
 * toMapPoints(rows, { lat: "lat", lon: "lon", value: "orders" })
 * // { kind: "points", points: [{ lon: -46.6, lat: -23.5, value: 42 }], min: 42, max: 42 }
 */
export function toMapPoints(
  rows: readonly Row[],
  spec: MapPointsSpec,
): MapPointsModel {
  if (rows.length === 0) return emptyPoints();
  const extra = spec.value === undefined ? [] : [spec.value];
  assertColumns(rows[0] ?? {}, spec.lat, [spec.lon, ...extra]);
  const points: MapPoint[] = [];
  for (const row of rows) {
    const point = keptPoint(row, spec);
    if (point !== null) points.push(point);
  }
  if (points.length === 0) return emptyPoints();
  const values = points.flatMap((point) =>
    point.value === null ? [] : [point.value],
  );
  return {
    kind: "points",
    points,
    min: values.length === 0 ? null : Math.min(...values),
    max: values.length === 0 ? null : Math.max(...values),
  };
}

function emptyPoints(): MapPointsModel {
  return { kind: "points", points: [], min: null, max: null };
}

/** One row's point, or null when it has no place on the shape. */
function keptPoint(row: Row, spec: MapPointsSpec): MapPoint | null {
  const lat = toY(row[spec.lat]);
  const lon = toY(row[spec.lon]);
  if (lat === null || lon === null) return null;
  if (Math.abs(lat) > LATITUDE_LIMIT) return null;
  if (Math.abs(lon) > LONGITUDE_LIMIT) return null;
  if (spec.value === undefined) return { lon, lat, value: null };
  const value = toY(row[spec.value]);
  if (value === null) return null;
  return { lon, lat, value };
}
