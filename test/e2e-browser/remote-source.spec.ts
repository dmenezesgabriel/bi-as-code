import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  collectConsoleErrors,
  expect,
  resultTables,
  test,
} from "./dev-server.fixture.js";
import { startDevServer } from "../lib/dev-server.js";
import { copyShippedProject } from "../lib/shipped-project.js";
import { serveStaticDir } from "../lib/static-server.js";

/**
 * A real DuckDB database the browser attaches: `warehouse.duckdb` and the
 * `warehouse.duckdb.wal` DuckDB keeps beside it, both written by duckdb-wasm's
 * node bindings (the same build the browser runs) with
 * `ATTACH '<path>' AS target; CREATE TABLE target.orders AS SELECT 'Widget' AS
 * product, 4 AS amount UNION ALL SELECT 'Gadget', 6; CHECKPOINT target;
 * DETACH target`. The pair travels together because the checkpoint leaves the
 * catalog complete only through the WAL, which DuckDB reads over HTTP exactly
 * as it reads it from disk — measured: with the WAL served, the browser sees
 * both rows; without it, the catalog opens empty. `fixtures/` is tracked, like
 * the parquet fixture beside it.
 */
const FIXTURE_DIR = join(import.meta.dirname, "fixtures");

/**
 * A project config declaring one remote source, read from the environment —
 * the shape the docs give an author, with the URL the spec's own second
 * origin answers on.
 */
const SOURCE_CONFIG = `export default {
  title: "biac",
  theme: "system",
  nav: { sidebar: true },
  sources: { warehouse: { url: process.env.BIAC_WAREHOUSE_URL } },
};
`;

/** A page whose query reads the source by catalog name, as any page reads a table. */
const WAREHOUSE_PAGE = `---
title: Warehouse
---

\`\`\`sql orders
select product, amount from warehouse.orders order by amount desc
\`\`\`

<Table data="orders" title="Warehouse orders" />
`;

/**
 * A declared source is attached in the browser, from a host that is not the
 * report's: the `.duckdb` file is a real database that a browser build can
 * attach, and the host exposes it with the CORS headers a ranged read needs.
 * The page then queries it by catalog name, with nothing in the page saying
 * where the data lives.
 */
test("a page reads a declared source attached from a second origin", async ({
  page,
}) => {
  // Arrange
  const dir = mkdtempSync(join(tmpdir(), "biac-warehouse-"));
  const projectDir = join(dir, "project");
  copyShippedProject(projectDir);
  writeFileSync(join(projectDir, "biac.config.ts"), SOURCE_CONFIG);
  writeFileSync(join(projectDir, "pages/warehouse.md"), WAREHOUSE_PAGE);
  const host = await serveStaticDir(FIXTURE_DIR, { allowOrigin: "*" });
  const server = await startDevServer(projectDir, {
    BIAC_WAREHOUSE_URL: `${host.url}/warehouse.duckdb`,
  });
  const errors = collectConsoleErrors(page);

  try {
    // Act
    const started = Date.now();
    await page.goto(`${server.url}warehouse`);
    const table = resultTables(page);
    await expect(table).toContainText("Gadget");
    const attachedIn = Date.now() - started;
    console.log(`attach + first rows: ${attachedIn} ms`);

    // Assert: rows come from the source, the first one ordered by its own column.
    expect(
      await table.locator("tbody tr").first().locator("td").allTextContents(),
    ).toEqual(["Gadget", "6"]);
    expect(await table.locator("tbody tr").count()).toBe(2);
    expect(errors).toEqual([]);
  } finally {
    server.kill();
    await host.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
