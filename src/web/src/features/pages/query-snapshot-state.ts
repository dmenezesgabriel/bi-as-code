import {
  decodeSnapshotRows,
  type PageQuerySnapshots,
  type SnapshotBlock,
} from "@contract/query-snapshots";
import type { InterpolatedQuery } from "./interpolate";
import type { QueryResult, SqlBlock } from "./types";

/** The run table a snapshot seed fills; satisfied by the registry's `BlockRuns`. */
export interface SnapshotRunTarget {
  readonly byName: Map<
    string,
    { readonly query: InterpolatedQuery; readonly key: string }
  >;
}

/** Stable `(sql, params)` identity shared by snapshot matching and run dedupe. */
export function queryKey(query: InterpolatedQuery): string {
  return JSON.stringify([query.sql, query.params], (_key, value: unknown) =>
    typeof value === "bigint" ? `${value}n` : value,
  );
}

/**
 * Initial results for every block: a block whose snapshot answers the
 * current interpolated query starts successful from decoded rows; every
 * other block starts loading and takes the live path.
 *
 * @example
 * initialResults(blocks, interpolated, aggregateOnly, page.initialSnapshots);
 */
export function initialResults(
  blocks: readonly SqlBlock[],
  interpolated: Readonly<Record<string, InterpolatedQuery>>,
  aggregateOnly: ReadonlySet<string>,
  snapshots: PageQuerySnapshots | undefined,
): Record<string, QueryResult> {
  return Object.fromEntries(
    blocks.map((block) => [
      block.name,
      snapshotResult(
        interpolated[block.name],
        aggregateOnly.has(block.name),
        snapshots?.[block.name],
      ) ?? { status: "loading" as const },
    ]),
  );
}

/**
 * True when every block has a snapshot matching the current interpolated
 * query and none is aggregate-only (whose shaped query the registry skips).
 *
 * @example
 * if (snapshotsMatchBlocks(blocks, interpolated, aggregateOnly, snapshots)) …
 */
export function snapshotsMatchBlocks(
  blocks: readonly SqlBlock[],
  interpolated: Readonly<Record<string, InterpolatedQuery>>,
  aggregateOnly: ReadonlySet<string>,
  snapshots: PageQuerySnapshots,
): boolean {
  return (
    blocks.length > 0 &&
    blocks.every(
      (block) =>
        snapshotResult(
          interpolated[block.name],
          aggregateOnly.has(block.name),
          snapshots[block.name],
        ) !== undefined,
    )
  );
}

/**
 * Marks snapshot-answered blocks as already settled for the live run table,
 * so activating live for one filter or param keeps every unchanged block on
 * its snapshot rows instead of resetting the whole page to loading.
 *
 * @example
 * seedSnapshotRuns(runs, sqlBlocks, interpolated, aggregateOnly, snapshots);
 */
export function seedSnapshotRuns(
  runs: SnapshotRunTarget,
  blocks: readonly SqlBlock[],
  interpolated: Readonly<Record<string, InterpolatedQuery>>,
  aggregateOnly: ReadonlySet<string>,
  snapshots: PageQuerySnapshots | undefined,
): void {
  if (snapshots === undefined) return;
  for (const block of blocks) {
    if (aggregateOnly.has(block.name)) continue;
    const query = interpolated[block.name];
    const snapshot = snapshots[block.name];
    if (
      query === undefined ||
      snapshot === undefined ||
      queryKey(query) !== snapshotKey(snapshot) ||
      runs.byName.has(block.name)
    ) {
      continue;
    }
    runs.byName.set(block.name, { query, key: queryKey(query) });
  }
}

function snapshotResult(
  query: InterpolatedQuery | undefined,
  aggregateOnly: boolean,
  snapshot: SnapshotBlock | undefined,
): QueryResult | undefined {
  if (query === undefined || aggregateOnly || snapshot === undefined) {
    return undefined;
  }
  if (queryKey(query) !== snapshotKey(snapshot)) return undefined;
  return { status: "success", rows: decodeSnapshotRows(snapshot.rows) };
}

function snapshotKey(snapshot: SnapshotBlock): string {
  return JSON.stringify(
    [snapshot.sql, snapshot.params],
    (_key, value: unknown) => (typeof value === "bigint" ? `${value}n` : value),
  );
}
