import type { ReactNode } from "react";
import type { FilterIds } from "../../filters/filter-ids";

/** Direction of one column sort — `desc` first, matching evidence's cycle. */
export type SortDirection = "asc" | "desc";

/**
 * Props of the `<Table>` MDX widget: `data` is the name a named ```sql
 * fence on the same page registered; `pageSize` caps visible rows before
 * the pager kicks in; `filters` names the page filters whose predicates
 * wrap the fence's query (a lone id or a list); `<Column>` children pick,
 * order and format the columns shown — none shows every column.
 */
export interface TableProps {
  readonly data: string;
  readonly pageSize?: number;
  readonly filters?: FilterIds;
  readonly children?: ReactNode;
}

/**
 * Props of the `<TableFilter>` input: `id` is the page filter the table (or
 * any other widget) declares in its `filters`; `data` names the ```sql
 * fence whose loaded result supplies the columns and values; `columns`
 * limits which of them can be picked; `title` is the trigger's text.
 */
export interface TableFilterProps {
  readonly id: string;
  readonly data: string;
  readonly columns?: readonly string[];
  readonly title?: string;
}

/**
 * Props of the `<Column>` data carrier `<Table>` reads: `id` names a result
 * column, `fmt` a format code (`num`/`usd`/`pct` scale against the column's
 * range), `title` the header text.
 */
export interface ColumnProps {
  readonly id: string;
  readonly fmt?: string;
  readonly title?: string;
}

/** Which edge a column's header and cells sit against. */
export type ColumnAlign = "left" | "right";

/**
 * A reader's layout over a table's columns: `order` lists every column the
 * result returned (hidden ones included, so showing one restores its place),
 * `hidden` names the ones left out, and `widths` the ones the reader resized
 * to a pixel width. `EMPTY_COLUMN_LAYOUT` means "as authored".
 */
export interface ColumnLayout {
  readonly hidden: readonly string[];
  readonly order: readonly string[];
  readonly widths: Readonly<Record<string, number>>;
}

/**
 * One column as `DataTable` renders it: `id` keys the row value (and the
 * sort), `title` is the header, `format` turns a raw cell into its text,
 * `align` places the header and every cell — `right` for numbers.
 */
export interface TableColumn {
  readonly id: string;
  readonly title: string;
  readonly format: (value: unknown) => string;
  readonly align: ColumnAlign;
}

/**
 * The table's sort state: which column and which way, or `null` when the
 * authored query order should show through.
 */
export interface Sort {
  readonly column: string;
  readonly direction: SortDirection;
}
