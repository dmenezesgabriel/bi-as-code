import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import {
  QuerySnapshotStore,
  SNAPSHOT_MAX_ROWS,
  snapshotStaticBlocks,
} from "./query-snapshots.js";

const tmpParent = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../node_modules/.tmp",
);
mkdirSync(tmpParent, { recursive: true });
const root = mkdtempSync(join(tmpParent, "biac-snapshots-"));
mkdirSync(join(root, "data"), { recursive: true });
writeFileSync(
  join(root, "data/orders.csv"),
  "id,day,amount\n1,2025-01-02,10.5\n2,2025-01-03,20\n",
);
writeFileSync(join(root, "data/flights.parquet"), "PAR1");

const store = new QuerySnapshotStore();

afterAll(async () => {
  await store.close();
  rmSync(root, { recursive: true, force: true });
});

describe("build-time query snapshots", () => {
  it("snapshots a local CSV query with the browser's JS-native cells", async () => {
    const blocks = [
      {
        name: "orders",
        sql: "select id, day::date as day, amount from orders order by id",
      },
    ];
    const tables = { orders: "data/orders.csv" };

    const plan = await snapshotStaticBlocks(store, root, blocks, tables);

    expect(plan?.snapshots.orders?.sql).toBe(blocks[0]?.sql);
    expect(plan?.snapshots.orders?.params).toEqual([]);
    expect(plan?.snapshots.orders?.rows).toEqual([
      { id: 1, day: ["$d", Date.UTC(2025, 0, 2)], amount: 10.5 },
      { id: 2, day: ["$d", Date.UTC(2025, 0, 3)], amount: 20 },
    ]);
  }, 20_000);

  it("leaves a block with template tokens on the live path", async () => {
    const plan = await snapshotStaticBlocks(
      store,
      root,
      [{ name: "q", sql: "select * from orders where id = {{params.id}}" }],
      { orders: "data/orders.csv" },
    );

    expect(plan).toBeNull();
  });

  it("leaves non-deterministic, remote and file-reading SQL on the live path", async () => {
    const tables = { orders: "data/orders.csv" };
    for (const sql of [
      "select now() as t",
      "select random() as r",
      "select * from read_csv_auto('orders.csv')",
      "select * from duckdb_extensions()",
      "select * from warehouse.orders",
      "select * from 'data/orders.csv'",
    ]) {
      const plan = await snapshotStaticBlocks(
        store,
        root,
        [{ name: "q", sql }],
        tables,
      );
      expect(plan, sql).toBeNull();
    }
  });

  it("leaves non-CSV and missing table sources on the live path", async () => {
    const parquet = await snapshotStaticBlocks(
      store,
      root,
      [{ name: "q", sql: "select 1" }],
      { f: "data/flights.parquet" },
    );
    const missing = await snapshotStaticBlocks(
      store,
      root,
      [{ name: "q", sql: "select 1" }],
      { f: "data/missing.csv" },
    );

    expect(parquet).toBeNull();
    expect(missing).toBeNull();
  });

  it("skips a result above the row cap instead of truncating it", async () => {
    const plan = await snapshotStaticBlocks(
      store,
      root,
      [{ name: "q", sql: `select * from range(${SNAPSHOT_MAX_ROWS + 1})` }],
      {},
    );

    expect(plan).toBeNull();
  });

  it("skips a page when any one of its blocks cannot be snapshotted", async () => {
    const plan = await snapshotStaticBlocks(
      store,
      root,
      [
        { name: "good", sql: "select id from orders" },
        { name: "bad", sql: "select random() as r" },
      ],
      { orders: "data/orders.csv" },
    );

    expect(plan).toBeNull();
  });
});

describe("aggregate-only snapshot exclusion", () => {
  it("leaves a page with a Histogram-only block on the live path", async () => {
    const plan = await snapshotStaticBlocks(
      store,
      root,
      [{ name: "q", sql: "select id from orders", aggregateOnly: true }],
      { orders: "data/orders.csv" },
    );

    expect(plan).toBeNull();
  });
});
