import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ArrowDownIcon,
  ArrowUpDownIcon,
  ArrowUpIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronsLeftIcon,
  ChevronsRightIcon,
  DownloadIcon,
} from "../../../components/icons";
import { Button } from "../../../components/button";
import { cn } from "../../../lib/cn";
import { usePrinting } from "../../chrome/print-mode";
import type { Row } from "../../data/types";
import { useRegisterTableControl } from "../../webmcp/webmcp-table-tools";
import type {
  TableControlHandle,
  TableControlReadout,
} from "../../webmcp/table-control-registry";
import {
  clearColumnWidth,
  moveColumn,
  seedColumnWidths,
  setColumnWidth,
  toggleColumnHidden,
  visibleColumnIds,
} from "./column-layout";
import { ColumnsMenu, type ColumnsMenuProps } from "./columns-menu";
import { ColumnDivider } from "./column-divider";
import { saveCsv } from "./save-csv";
import { nextSort, sortRows } from "./sort-rows";
import { TableEmpty } from "./states";
import { defaultTableColumns } from "./table-columns";
import { toCsv } from "./table-csv";
import { useColumnLayout } from "./use-column-layout";
import type { ColumnAlign, Sort, TableColumn } from "./types";

const ALIGN_CLASS: Record<ColumnAlign, string> = {
  left: "text-left",
  right: "text-right",
};

/**
 * The table's presentational core: renders already-materialized `rows`
 * with header-click sorting (none → desc → asc → none, tracked by
 * `aria-sort` on the `th`) and page-size pagination. Sort and page are
 * component-local and reset on reload, and a sort change returns to the
 * first page. The reader also owns the columns: the footer's `Columns`
 * menu hides, shows and reorders them, each header's right edge resizes
 * one, and that layout persists per page and block through
 * `useColumnLayout` — only the layout survives a reload, never the sort.
 * Consumers with a `QueryResult` union handle loading/error themselves
 * through `./states`; `rows` empty renders the shared empty state here.
 * `columns` picks, orders, titles and formats what shows; without it every
 * column shows under its humanized name with numbers as `num0`. Sort
 * always compares the raw values, never the formatted text. A download
 * button under the table saves every row, in the current sort and column
 * order and under the shown column titles, as `<downloadName>.csv`. The
 * table registers its sort and page with the page's table registry, which
 * exposes them to an in-browser agent through `sort_table` and
 * `paginate_table`, so a tool call reaches the state a click does.
 *
 * On paper the table is not paged: `usePrinting` makes every row render,
 * the footer reduces to its row count, and the sort and resize controls
 * drop out — a printed page has no pager to reach the rows a sheet left
 * behind.
 *
 * @example
 * <DataTable rows={result.rows} downloadName="orders" pageSize={25} />
 * <DataTable rows={result.rows} downloadName="orders" columns={resolveTableColumns(result.rows, specs)} />
 */
export function DataTable({
  rows,
  downloadName,
  pageSize = 10,
  columns,
  warmOnIntent = false,
}: {
  rows: readonly Row[];
  downloadName: string;
  pageSize?: number;
  columns?: readonly TableColumn[];
  warmOnIntent?: boolean;
}) {
  const [sort, setSort] = useState<Sort | null>(null);
  const [page, setPage] = useState(0);
  const printing = usePrinting();
  const allColumns = columns ?? defaultTableColumns(rows);
  const control = useColumnLayout(
    downloadName,
    allColumns.map((column) => column.id),
  );
  const layout = control.layout;
  const columnById = new Map(allColumns.map((column) => [column.id, column]));
  const shown = visibleColumnIds(layout).flatMap((id) => {
    const column = columnById.get(id);
    return column === undefined ? [] : [column];
  });
  const authored = allColumns.map((column) => column.id).join("\u0000");
  const menu: ColumnsMenuProps = {
    columns: allColumns,
    order: layout.order,
    hidden: layout.hidden,
    isCustom:
      layout.hidden.length > 0 ||
      Object.keys(layout.widths).length > 0 ||
      layout.order.join("\u0000") !== authored,
    onToggle: (id) =>
      control.update((current) => toggleColumnHidden(current, id)),
    onMove: (id, toIndex) =>
      control.update((current) => moveColumn(current, id, toIndex)),
    onToggleAll: () =>
      control.update((current) => ({
        ...current,
        hidden: current.hidden.length === 0 ? [...current.order] : [],
      })),
    onReset: control.reset,
  };
  const sorted = useMemo(
    () => (sort === null ? rows : sortRows(rows, sort)),
    [rows, sort],
  );
  const pageCount = Math.ceil(rows.length / pageSize);
  // `page` can outlive the data: when a `{{params}}` re-run shrinks `rows`,
  // the view clamps to the last available page instead of rendering nothing.
  // An empty result floors the clamp at zero; its body never renders.
  const current = Math.min(page, Math.max(pageCount - 1, 0));
  const readout = useRef<TableControlReadout>({
    name: downloadName,
    columns: [],
    sort: null,
    page: 1,
    pageCount: 0,
    rowCount: 0,
  });
  // Published after commit, not during render: the table tools answer from
  // the state a reader sees. A ref keeps the handle's identity stable, so the
  // page does not re-register three tools on every sort, page or filter change.
  useEffect(() => {
    readout.current = {
      name: downloadName,
      columns: shown.map((column) => ({ id: column.id, title: column.title })),
      sort,
      page: current + 1,
      pageCount,
      rowCount: rows.length,
    };
  });
  const tableControl = useMemo<TableControlHandle>(
    () => ({
      name: downloadName,
      read: () => readout.current,
      sort: (column, direction) => {
        const next = direction === null ? null : { column, direction };
        setSort(next);
        setPage(0);
        return { ...readout.current, sort: next, page: 1 };
      },
      goToPage: (target) => {
        setPage(target - 1);
        return { ...readout.current, page: target };
      },
    }),
    [downloadName],
  );
  useRegisterTableControl(rows.length === 0 ? undefined : tableControl);

  if (rows.length === 0) return <TableEmpty />;

  // Paper carries every row: a pager does not print, so a sheet that held
  // one page would lose the rest of the result without saying so.
  const visible = printing
    ? sorted
    : sorted.slice(current * pageSize, (current + 1) * pageSize);

  const onSort = (column: string) => {
    setSort((prev) => nextSort(prev, column));
    setPage(0);
  };

  const ids = shown.map((column) => column.id);
  const hasWidths = Object.keys(layout.widths).length > 0;
  const frozenWidth = ids.reduce(
    (sum, id) => sum + (layout.widths[id] ?? 0),
    0,
  );

  const footer = (
    <TableFooter
      current={current}
      pageCount={pageCount}
      totalRows={rows.length}
      printing={printing}
      onPage={setPage}
      menu={menu}
      onDownload={() => saveCsv(`${downloadName}.csv`, toCsv(sorted, shown))}
      downloadDisabled={shown.length === 0}
    />
  );

  if (shown.length === 0) {
    return (
      <div className="py-2" data-warm-intent={warmOnIntent ? "" : undefined}>
        <div className="flex items-center justify-between border-b border-border py-2 text-sm text-muted-foreground">
          <span>No columns shown.</span>
          {!printing && (
            <Button className="h-7 px-2 text-xs" onClick={control.reset}>
              Show all columns
            </Button>
          )}
        </div>
        {footer}
      </div>
    );
  }

  return (
    <div className="py-2" data-warm-intent={warmOnIntent ? "" : undefined}>
      <div className="overflow-x-auto">
        <table
          className={cn(
            "w-full border-collapse text-sm tabular-nums",
            hasWidths && "table-fixed",
          )}
          style={hasWidths ? { minWidth: `${frozenWidth}px` } : undefined}
        >
          <colgroup>
            {shown.map((column) => (
              <col
                key={column.id}
                style={
                  layout.widths[column.id] === undefined
                    ? undefined
                    : { width: `${layout.widths[column.id]}px` }
                }
              />
            ))}
          </colgroup>
          <thead>
            <tr>
              {shown.map((column) => (
                <SortableHeader
                  key={column.id}
                  column={column}
                  sort={sort}
                  printing={printing}
                  onSort={onSort}
                  width={layout.widths[column.id]}
                  ids={ids}
                  onSeed={(measured) =>
                    control.update((current) =>
                      seedColumnWidths(current, measured),
                    )
                  }
                  onResize={(id, width) =>
                    control.update((current) =>
                      setColumnWidth(current, id, width),
                    )
                  }
                  onResetWidth={(id) =>
                    control.update((current) => clearColumnWidth(current, id))
                  }
                />
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map((row, index) => (
              // A sql result row has no stable id and may duplicate another
              // row byte-for-byte, so position is its identity — the result
              // set re-renders wholesale on every new QueryResult.

              // Hover tints through `--accent`, the same hover token the
              // chrome's buttons wear: `--muted` collapses onto `--card`
              // in dark mode, where the tint would vanish.
              <tr
                key={index}
                className="transition-colors duration-(--motion-duration) ease-(--motion-ease) hover:bg-accent"
              >
                {shown.map((column) => (
                  <td
                    key={column.id}
                    className={cn(
                      "border-b border-border py-1 pr-4 whitespace-nowrap",
                      ALIGN_CLASS[column.align],
                    )}
                  >
                    {column.format(row[column.id])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {footer}
    </div>
  );
}

function SortableHeader({
  column,
  sort,
  printing,
  onSort,
  width,
  ids,
  onSeed,
  onResize,
  onResetWidth,
}: {
  column: TableColumn;
  sort: Sort | null;
  printing: boolean;
  onSort: (column: string) => void;
  width: number | undefined;
  ids: readonly string[];
  onSeed: (measured: Readonly<Record<string, number>>) => void;
  onResize: (id: string, width: number) => void;
  onResetWidth: (id: string) => void;
}) {
  const active = sort?.column === column.id ? sort.direction : null;
  return (
    <th
      aria-sort={ariaSortValue(active)}
      aria-label={column.title}
      className={cn(
        "relative border-b border-border-strong py-1 pr-4 font-medium",
        ALIGN_CLASS[column.align],
      )}
    >
      {printing ? (
        <span className={ALIGN_CLASS[column.align]}>{column.title}</span>
      ) : (
        <SortButton
          column={column}
          active={active}
          onSort={() => onSort(column.id)}
        />
      )}
      {!printing && (
        <ColumnDivider
          title={column.title}
          width={width}
          ids={ids}
          onSeed={onSeed}
          onResize={(next) => onResize(column.id, next)}
          onReset={() => onResetWidth(column.id)}
        />
      )}
    </th>
  );
}

/** The header's sort control: its title and the direction it would apply. */
function SortButton({
  column,
  active,
  onSort,
}: {
  column: TableColumn;
  active: Sort["direction"] | null;
  onSort: () => void;
}) {
  return (
    // A right-aligned header leads with its glyph so the title's edge sits
    // flush over the figures below, whatever glyph the sort shows. The
    // button repeats the column's alignment: a <button> centres its own
    // lines, so a wrapped title would drift off the column's edge.
    <button
      type="button"
      onClick={onSort}
      className={cn(
        "inline-flex items-center gap-1 focus-visible:-outline-offset-2",
        ALIGN_CLASS[column.align],
        column.align === "right" && "flex-row-reverse",
      )}
    >
      {column.title}
      <SortGlyph direction={active} />
    </button>
  );
}

function ariaSortValue(
  active: Sort["direction"] | null,
): "none" | "ascending" | "descending" {
  if (active === "desc") return "descending";
  if (active === "asc") return "ascending";
  return "none";
}

function SortGlyph({ direction }: { direction: Sort["direction"] | null }) {
  if (direction === "desc") return <ArrowDownIcon />;
  if (direction === "asc") return <ArrowUpIcon />;
  return <ArrowUpDownIcon className="opacity-40" />;
}

/**
 * The row under the table: the pager (only past one page), the column-layout
 * menu and the download button, which stays at the right edge whatever the
 * page count.
 */
function TableFooter({
  current,
  pageCount,
  totalRows,
  printing,
  onPage,
  menu,
  onDownload,
  downloadDisabled,
}: {
  current: number;
  pageCount: number;
  totalRows: number;
  printing: boolean;
  onPage: (page: number) => void;
  menu: ColumnsMenuProps;
  onDownload: () => void;
  downloadDisabled: boolean;
}) {
  if (printing) {
    return (
      <div className="py-1 text-xs text-muted-foreground-faded">
        {totalRows} rows
      </div>
    );
  }
  const paged = pageCount > 1;
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-2 py-1 text-xs text-muted-foreground-faded">
      {paged && (
        <span>
          Page {current + 1} of {pageCount} · {totalRows} rows
        </span>
      )}
      <div className="ml-auto flex items-center gap-1">
        {paged && (
          <PagerButtons
            current={current}
            pageCount={pageCount}
            onPage={onPage}
          />
        )}
        <ColumnsMenu {...menu} />
        <PagerButton
          label="Download CSV"
          disabled={downloadDisabled}
          onClick={onDownload}
        >
          <DownloadIcon />
        </PagerButton>
      </div>
    </div>
  );
}

function PagerButtons({
  current,
  pageCount,
  onPage,
}: {
  current: number;
  pageCount: number;
  onPage: (page: number) => void;
}) {
  return (
    <>
      <PagerButton
        label="First page"
        disabled={current === 0}
        onClick={() => onPage(0)}
      >
        <ChevronsLeftIcon />
      </PagerButton>
      <PagerButton
        label="Previous page"
        disabled={current === 0}
        onClick={() => onPage(current - 1)}
      >
        <ChevronLeftIcon />
      </PagerButton>
      <PagerButton
        label="Next page"
        disabled={current === pageCount - 1}
        onClick={() => onPage(current + 1)}
      >
        <ChevronRightIcon />
      </PagerButton>
      <PagerButton
        label="Last page"
        disabled={current === pageCount - 1}
        onClick={() => onPage(pageCount - 1)}
      >
        <ChevronsRightIcon />
      </PagerButton>
    </>
  );
}

function PagerButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Button
      variant="icon"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </Button>
  );
}
