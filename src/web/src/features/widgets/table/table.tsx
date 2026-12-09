import type { ReactElement } from "react";
import type { Row } from "../../data/types";
import { useFilteredQueryRows } from "../../filters/use-filtered-query-rows";
import { collectItemChildren } from "../markdown/collect-children";
import { ColumnError, FormatError } from "../value/types";
import { Column } from "./column";
import { DataTable } from "./data-table";
import { PivotError, pivotRows } from "./pivot";
import { TableError, TableLoading } from "./states";
import { pivotTableColumns, resolveTableColumns } from "./table-columns";
import type {
  ColumnProps,
  PivotResult,
  PivotSpec,
  TableColumn,
  TableProps,
} from "./types";

/**
 * The `<Table>` MDX widget: `data` names a ```sql fence whose registry
 * result it renders through `DataTable` — sort and pagination are local
 * transforms over the already-materialized rows, so interactions never
 * re-query. `filters` names page filters whose predicates wrap the fence's
 * query; with no filter contributing, the registry's unfiltered result
 * shows. `<Column>` children pick, order, title and format the columns;
 * without them every column shows, numbers as `num0`. `pivot` and `value`
 * instead transpose one result column into generated columns, aggregating
 * the measure per remaining row key; a pivot cannot also declare `<Column>`
 * children. A `data` that names no registered block (typo, or a page with no
 * sql fences at all), a `<Column>` naming no result column, a `fmt` its
 * values cannot take, or a pivot the rows cannot satisfy renders an inline
 * alert instead of throwing inside MDX: one bad widget must not take down
 * the page around it.
 *
 * @example
 * <Table data="weekly_trend" />
 * <Table data="orders" pageSize={25} filters="region" />
 * <Table data="orders"><Column id="revenue" fmt="usd" title="Revenue" /></Table>
 * <Table data="orders" pivot="region" value="orders" />
 */
export function Table({
  data,
  pageSize = 10,
  filters,
  children,
  pivot,
  value,
  agg,
}: TableProps) {
  const result = useFilteredQueryRows(data, filters);
  const specs = collectItemChildren<ColumnProps>(
    children,
    Column,
    "Column",
    "id",
  );
  if (typeof specs === "string") {
    return <TableError name={data} message={specs} />;
  }
  const pivotError = pivotSpecError({
    pivot,
    value,
    agg,
    hasColumns: specs.length > 0,
  });
  if (pivotError !== undefined) {
    return <TableError name={data} message={pivotError} />;
  }
  if (result === undefined) {
    return (
      <TableError
        name={data}
        message="no sql fence on this page declares this name"
      />
    );
  }
  if (result.status === "loading") return <TableLoading rows={pageSize} />;
  if (result.status === "error") {
    return <TableError name={data} message={result.message} />;
  }
  if (pivot !== undefined && value !== undefined) {
    return (
      <PivotTable
        name={data}
        rows={result.rows}
        spec={{ pivot, value, agg }}
        pageSize={pageSize}
      />
    );
  }
  const columns = specs.map((spec) => spec.props);
  return (
    <ColumnsTable
      name={data}
      rows={result.rows}
      specs={columns}
      pageSize={pageSize}
    />
  );
}

/**
 * The authored pivot conflicts a table renders inline: half a spec names
 * the prop it needs, and `<Column>` children cannot coexist with a pivot
 * because the generated columns have no authored ids.
 */
function pivotSpecError({
  pivot,
  value,
  agg,
  hasColumns,
}: {
  pivot: string | undefined;
  value: string | undefined;
  agg: string | undefined;
  hasColumns: boolean;
}): string | undefined {
  if (pivot === undefined && value === undefined) {
    if (agg === undefined) return undefined;
    return `agg="${agg}" needs pivot="<column>" and value="<measure>"`;
  }
  if (pivot === undefined) {
    return `value="${value}" needs pivot="<column>" — the result column whose values become columns`;
  }
  if (value === undefined) {
    return `pivot="${pivot}" needs value="<measure>" — the result column each cell aggregates`;
  }
  if (hasColumns) {
    return "a pivoted table cannot also declare <Column> children";
  }
  return undefined;
}

/** The pivot path: a pure transpose of the materialized rows, its typed
 * failure rendered inline, then the ordinary sortable table over the
 * generated columns. */
function PivotTable({
  name,
  rows,
  spec,
  pageSize,
}: {
  name: string;
  rows: readonly Row[];
  spec: PivotSpec;
  pageSize: number;
}): ReactElement {
  let result: PivotResult;
  try {
    result = pivotRows(rows, spec);
  } catch (error) {
    if (error instanceof PivotError) {
      return <TableError name={name} message={error.message} />;
    }
    throw error;
  }
  return (
    <DataTable
      rows={result.rows}
      downloadName={name}
      pageSize={pageSize}
      columns={pivotTableColumns(result)}
    />
  );
}

/**
 * Resolves the `<Column>` specs against the materialized rows; a typed
 * author error (`ColumnError`, `FormatError`) renders inline, anything
 * unexpected rethrows.
 */
function ColumnsTable({
  name,
  rows,
  specs,
  pageSize,
}: {
  name: string;
  rows: readonly Row[];
  specs: readonly ColumnProps[];
  pageSize: number;
}): ReactElement {
  if (specs.length === 0) {
    return <DataTable rows={rows} downloadName={name} pageSize={pageSize} />;
  }
  let columns: TableColumn[];
  try {
    columns = resolveTableColumns(rows, specs);
  } catch (error) {
    if (error instanceof ColumnError || error instanceof FormatError) {
      return <TableError name={name} message={error.message} />;
    }
    throw error;
  }
  return (
    <DataTable
      rows={rows}
      downloadName={name}
      pageSize={pageSize}
      columns={columns}
    />
  );
}
