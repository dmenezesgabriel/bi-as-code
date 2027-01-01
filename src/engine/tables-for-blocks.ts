import type { SqlBlock, SqlTableMap } from "./types.js";

/**
 * The tables a closure's SQL names, word-bounded — `orders` does not match
 * inside `orders_x`. A name appearing in a string literal is a harmless
 * false positive: one extra ranged read against a file the viewer may fetch
 * anyway (ADR-0005).
 *
 * @example
 * tablesForBlocks([{ name: "q", sql: "select * from orders" }], { orders: "data/orders.csv" });
 * // → { orders: "data/orders.csv" }
 */
export function tablesForBlocks(
  blocks: readonly SqlBlock[],
  tables: SqlTableMap,
): SqlTableMap {
  const sql = blocks.map((block) => block.sql).join("\n");
  return Object.fromEntries(
    Object.entries(tables).filter(([name]) =>
      // Escaped by escapeRegExp before interpolation.
      // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp
      new RegExp(`\\b${escapeRegExp(name)}\\b`).test(sql),
    ),
  );
}

function escapeRegExp(name: string): string {
  return name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
