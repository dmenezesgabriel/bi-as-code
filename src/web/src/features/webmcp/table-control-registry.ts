import type {
  PageTableColumnState,
  PageTableSortState,
  PageTableState,
} from "@contract/agent";
import type { SortDirection } from "../widgets/table/types";

/**
 * What one mounted table reports: its fence name, visible columns and the
 * sort, page and row count a reader sees now. The registry adds the id that
 * addresses this mount, because one fence may render as two tables.
 */
export interface TableControlReadout {
  readonly name: string;
  readonly columns: readonly PageTableColumnState[];
  readonly sort: PageTableSortState | null;
  /** 1-based page shown, after clamping to the current row count. */
  readonly page: number;
  readonly pageCount: number;
  readonly rowCount: number;
}

/**
 * One mounted table's control surface. Mutations return the readout the
 * reader will see once React commits them, so a tool can answer at once;
 * `read` returns the committed state.
 */
export interface TableControlHandle {
  readonly name: string;
  read(): TableControlReadout;
  sort(column: string, direction: SortDirection | null): TableControlReadout;
  goToPage(page: number): TableControlReadout;
}

/** Every table mounted on the open page, addressable by the ids it assigns. */
export interface TableControlRegistry {
  list(): readonly PageTableState[];
  get(id: string): TableControlHandle | undefined;
  /** Adds one mounted table; the returned disposer removes exactly it. */
  register(handle: TableControlHandle): () => void;
}

/**
 * Creates the page-scoped table registry the WebMCP table tools read. Two
 * mounts of one fence get `name` and `name#2`, in mount order, so a tool call
 * always names exactly one table — a click sorts one, not both.
 *
 * @example
 * const registry = createTableControlRegistry();
 * const dispose = registry.register(handle);
 */
export function createTableControlRegistry(): TableControlRegistry {
  const handles = new Map<string, TableControlHandle>();
  return {
    list: () =>
      [...handles].map(([id, handle]) => tableState(id, handle.read())),
    get: (id) => handles.get(id),
    register: (handle) => {
      const id = nextId(handle.name, handles);
      handles.set(id, handle);
      return () => {
        if (handles.get(id) === handle) handles.delete(id);
      };
    },
  };
}

/** Pairs one readout with the id the registry assigned for its mount. */
export function tableState(
  id: string,
  readout: TableControlReadout,
): PageTableState {
  return {
    id,
    name: readout.name,
    columns: readout.columns,
    sort: readout.sort,
    page: readout.page,
    pageCount: readout.pageCount,
    rowCount: readout.rowCount,
  };
}

function nextId(
  name: string,
  handles: ReadonlyMap<string, TableControlHandle>,
): string {
  if (!handles.has(name)) return name;
  let suffix = 2;
  while (handles.has(`${name}#${suffix}`)) suffix += 1;
  return `${name}#${suffix}`;
}
