import { render } from "@testing-library/react";
import type { ReactNode } from "react";
import { FakeDuckDb } from "../data/fake-duckdb";
import { DuckDbProvider } from "../data/runtime";
import { QueryRegistryProvider } from "../pages/query-registry";
import type { SqlBlock, SqlTableMap } from "../pages/types";
import { FakeFilterUrlPort } from "./fake-url-port";
import { FiltersProvider } from "./page-filters-context";

/**
 * Mounts a probe inside a page's providers exactly as a compiled page does —
 * the query registry over a fake runtime, the page's `Filters` seeded from
 * `url` — so a hook test reads a filter the way the browser would. Every
 * hook test that needs a whole page mounts them here, so a change to the
 * provider stack reaches all of them at once.
 *
 * @example
 * const { db } = renderWithPageFilters({ db: FakeDuckDb.withRows(rows), sqlBlocks: [ORDERS], children: <Probe /> });
 */
export function renderWithPageFilters({
  db = new FakeDuckDb(),
  sqlBlocks = [],
  sqlTables = {},
  params = {},
  url,
  children,
}: {
  db?: FakeDuckDb;
  sqlBlocks?: readonly SqlBlock[];
  sqlTables?: SqlTableMap;
  params?: Readonly<Record<string, unknown>>;
  url?: string;
  children: ReactNode;
}): { db: FakeDuckDb } {
  render(
    <DuckDbProvider db={db}>
      <QueryRegistryProvider
        sqlBlocks={sqlBlocks}
        sqlTables={sqlTables}
        params={params}
      >
        <FiltersProvider port={new FakeFilterUrlPort(url)}>
          {children}
        </FiltersProvider>
      </QueryRegistryProvider>
    </DuckDbProvider>,
  );
  return { db };
}
