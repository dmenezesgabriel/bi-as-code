import type { PageTableResult, PageTablesResult } from "@contract/agent";
import {
  LIST_TABLES_TOOL,
  PAGINATE_TABLE_TOOL,
  SORT_TABLE_TOOL,
  parsePageControlParams,
} from "@contract/page-controls";
import type { SortDirection } from "../widgets/table/types";
import {
  tableState,
  type TableControlHandle,
  type TableControlReadout,
  type TableControlRegistry,
} from "./table-control-registry";
import type { WebMcpTool } from "./webmcp-context";

/**
 * The WebMCP tools for the tables mounted on one page. They read and mutate
 * the same local sort and page the header and pager controls do, so a call
 * equals the click that reaches the same state.
 *
 * @example
 * const tools = tableWebMcpTools(createTableControlRegistry());
 * await tools[1].execute({ table: "orders", column: "amount", direction: "asc" });
 */
export function tableWebMcpTools(
  registry: TableControlRegistry,
): readonly WebMcpTool[] {
  return [
    {
      ...LIST_TABLES_TOOL,
      execute: (): PageTablesResult => ({ tables: registry.list() }),
    },
    {
      ...SORT_TABLE_TOOL,
      execute: (input) => sortTable(registry, input),
    },
    {
      ...PAGINATE_TABLE_TOOL,
      execute: (input) => paginateTable(registry, input),
    },
  ];
}

function sortTable(
  registry: TableControlRegistry,
  input: Readonly<Record<string, unknown>>,
): PageTableResult {
  const { table, column, direction } = parsePageControlParams(
    SORT_TABLE_TOOL,
    input,
  );
  const { handle, readout } = requireTable(registry, table);
  requireColumn(table, readout, column);
  return {
    table: tableState(table, handle.sort(column, sortDirection(direction))),
  };
}

function paginateTable(
  registry: TableControlRegistry,
  input: Readonly<Record<string, unknown>>,
): PageTableResult {
  const { table, page } = parsePageControlParams(PAGINATE_TABLE_TOOL, input);
  const { handle, readout } = requireTable(registry, table);
  requirePage(table, readout, page);
  return { table: tableState(table, handle.goToPage(page)) };
}

/** `none` is the header's third click: back to the query order. */
function sortDirection(
  direction: "asc" | "desc" | "none",
): SortDirection | null {
  return direction === "none" ? null : direction;
}

interface MountedTable {
  readonly handle: TableControlHandle;
  readonly readout: TableControlReadout;
}

function requireTable(
  registry: TableControlRegistry,
  id: string,
): MountedTable {
  const handle = registry.get(id);
  if (handle !== undefined) return { handle, readout: handle.read() };
  const available = registry.list().map((table) => table.id);
  const expected =
    available.length === 0
      ? "but no table is mounted"
      : `one of ${available.map((name) => JSON.stringify(name)).join(", ")}`;
  throw new Error(
    `Unknown table ${JSON.stringify(id)}; expected an id from list_tables, ${expected}`,
  );
}

function requireColumn(
  id: string,
  readout: TableControlReadout,
  column: string,
): void {
  if (readout.columns.some((candidate) => candidate.id === column)) return;
  throw new Error(
    `Unknown column ${JSON.stringify(column)} for table ${JSON.stringify(id)}; expected one of ${readout.columns.map((candidate) => JSON.stringify(candidate.id)).join(", ")}`,
  );
}

function requirePage(
  id: string,
  readout: TableControlReadout,
  page: number,
): void {
  if (page <= readout.pageCount) return;
  throw new Error(
    `Invalid page ${page} for table ${JSON.stringify(id)}; expected 1 to ${readout.pageCount} (${readout.rowCount} rows)`,
  );
}
