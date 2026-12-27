/**
 * The wire shape of build-time query snapshots embedded in a page module.
 * Plain JSON loses `Date`, `BigInt`, `NaN`/`Infinity`, arrays and structs,
 * so cells travel tagged: primitives stay bare, everything else is a
 * `["$tag", payload]` array. Both the engine encoder and the browser decoder
 * live here so the two sides cannot drift.
 */
export type SnapshotCell =
  | null
  | boolean
  | number
  | string
  | readonly SnapshotCell[]
  | { readonly [key: string]: SnapshotCell };

export type SnapshotRow = Readonly<Record<string, SnapshotCell>>;

/** One block's result computed at build time for its default params. */
export interface SnapshotBlock {
  /** Interpolated SQL text the snapshot answers. */
  readonly sql: string;
  /** Bound params the snapshot answers (empty for a static block). */
  readonly params: readonly SnapshotCell[];
  /** Encoded result rows, decoded with {@link decodeSnapshotRows}. */
  readonly rows: readonly SnapshotRow[];
}

/** Page block name → its build-time result. */
export type PageQuerySnapshots = Readonly<Record<string, SnapshotBlock>>;

/**
 * Encodes a query-result cell for the page module: JSON-safe, lossless for
 * dates, non-finite numbers, bigints, arrays, structs and binary values.
 *
 * @example
 * encodeSnapshotCell(new Date(0)); // → ["$d", 0]
 */
export function encodeSnapshotCell(value: unknown): SnapshotCell {
  if (
    value === null ||
    typeof value === "boolean" ||
    typeof value === "string"
  ) {
    return value;
  }
  if (typeof value === "number") return encodeNumber(value);
  if (typeof value === "bigint") return ["$b", value.toString()];
  if (value === undefined) return ["$u"];
  if (value instanceof Date) {
    const time = value.getTime();
    return ["$d", Number.isNaN(time) ? "NaN" : time];
  }
  if (value instanceof Uint8Array) return ["$bin", [...value]];
  if (Array.isArray(value)) return ["$l", value.map(encodeSnapshotCell)];
  if (typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).map(
      ([key, item]) => [key, encodeSnapshotCell(item)] as const,
    );
    return ["$s", Object.fromEntries(entries)];
  }
  throw new Error(
    `Cannot encode snapshot cell of type ${typeof value} (expected a JSON value, Date, bigint, Uint8Array, array or object)`,
  );
}

function encodeNumber(value: number): SnapshotCell {
  if (Number.isNaN(value)) return ["$n", "NaN"];
  if (value === Infinity) return ["$n", "Infinity"];
  if (value === -Infinity) return ["$n", "-Infinity"];
  if (Object.is(value, -0)) return ["$n", "-0"];
  return value;
}

/**
 * Decodes a tagged cell back to the value widgets read: `Date` for dates,
 * `bigint` for bigints, `Uint8Array` for binary, plain arrays and objects
 * for lists and structs.
 *
 * @example
 * decodeSnapshotCell(["$d", 0]) instanceof Date; // true
 */
export function decodeSnapshotCell(cell: SnapshotCell): unknown {
  if (Array.isArray(cell)) return decodeTagged(cell);
  if (cell !== null && typeof cell === "object") {
    return Object.fromEntries(
      Object.entries(cell).map(([key, item]) => [
        key,
        decodeSnapshotCell(item),
      ]),
    );
  }
  return cell;
}

function decodeTagged(cell: readonly SnapshotCell[]): unknown {
  const tag = cell[0];
  const payload = cell[1];
  switch (tag) {
    case "$d":
      return new Date(payload === "NaN" ? Number.NaN : (payload as number));
    case "$n":
      return decodeNumber(payload as string);
    case "$b":
      return BigInt(payload as string);
    case "$bin":
      return Uint8Array.from(payload as readonly number[]);
    case "$l":
      return (payload as readonly SnapshotCell[]).map(decodeSnapshotCell);
    case "$s": {
      const record = payload as Readonly<Record<string, SnapshotCell>>;
      return Object.fromEntries(
        Object.entries(record).map(([key, item]) => [
          key,
          decodeSnapshotCell(item),
        ]),
      );
    }
    case "$u":
      return undefined;
    default:
      throw new Error(
        `Unknown snapshot cell tag ${JSON.stringify(tag)} (expected one of $d, $n, $b, $bin, $l, $s, $u)`,
      );
  }
}

function decodeNumber(payload: string): number {
  if (payload === "NaN") return Number.NaN;
  if (payload === "Infinity") return Infinity;
  if (payload === "-Infinity") return -Infinity;
  if (payload === "-0") return -0;
  throw new Error(
    `Unknown non-finite number ${JSON.stringify(payload)} (expected NaN, Infinity, -Infinity or -0)`,
  );
}

/**
 * Encodes every row of a query result, preserving field names and cell types.
 *
 * @example
 * encodeSnapshotRows([{ day: new Date(0) }]); // → [{ day: ["$d", 0] }]
 */
export function encodeSnapshotRows(
  rows: readonly Readonly<Record<string, unknown>>[],
): SnapshotRow[] {
  return rows.map((row) =>
    Object.fromEntries(
      Object.entries(row).map(([key, value]) => [
        key,
        encodeSnapshotCell(value),
      ]),
    ),
  );
}

/**
 * Decodes every encoded row back to the `Row` shape widgets render.
 *
 * @example
 * decodeSnapshotRows([{ day: ["$d", 0] }]); // → [{ day: new Date(0) }]
 */
export function decodeSnapshotRows(
  rows: readonly SnapshotRow[],
): Record<string, unknown>[] {
  return rows.map((row) =>
    Object.fromEntries(
      Object.entries(row).map(([key, value]) => [
        key,
        decodeSnapshotCell(value),
      ]),
    ),
  );
}
