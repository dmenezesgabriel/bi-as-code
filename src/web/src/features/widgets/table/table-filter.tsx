import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type RefObject,
} from "react";
import { Button } from "../../../components/button";
import { buttonSurface } from "../../../components/button-surface";
import { Input } from "../../../components/field";
import {
  CheckIcon,
  ChevronLeftIcon,
  ListFilterIcon,
} from "../../../components/icons";
import { popupSurface } from "../../../components/popup-surface";
import { Popover } from "../../../components/popover";
import { cn } from "../../../lib/cn";
import type { Row } from "../../data/types";
import type { Filter } from "../../filters/filter";
import { FilterChip } from "../../filters/filter-chip";
import { usePageFilter } from "../../filters/use-page-filter";
import { useQueryResults } from "../../pages/query-registry";
import { formatTitle } from "./format-title";
import { TableError } from "./states";
import {
  describeCondition,
  describeFilterState,
  deserializeTableFilter,
  distinctValues,
  EMPTY_TABLE_FILTER,
  filterableColumns,
  reconcileTableFilter,
  removeCondition,
  serializeTableFilter,
  setCondition,
  tableFilterClause,
  type ColumnCondition,
  type FilterableColumn,
  type FilterableKind,
  type TableFilterState,
} from "./table-filter-model";
import type { TableFilterProps } from "./types";

const NO_ROWS: readonly Row[] = [];

const KIND_LABEL: Record<FilterableKind, string> = {
  text: "Text",
  number: "Number",
  date: "Date",
};

/** The trigger and chips row's vertical inset; matches the table's own. */
const ROW = "flex flex-wrap items-center gap-2 py-1";

/** One open selector's uncommitted choices, before Apply writes the filter. */
interface FilterDraft {
  readonly column: FilterableColumn;
  readonly values: readonly string[];
  readonly min: string;
  readonly max: string;
  readonly from: string;
  readonly to: string;
}

type FilterFace =
  | {
      readonly kind: "disabled";
      readonly title: string;
      readonly busy?: boolean;
    }
  | { readonly kind: "error"; readonly name: string; readonly message: string }
  | { readonly kind: "none" }
  | {
      readonly kind: "ready";
      readonly filter: Filter<TableFilterState>;
      readonly title: string;
      readonly offered: readonly FilterableColumn[];
      readonly conditions: readonly ColumnCondition[];
      readonly rows: readonly Row[];
    };

/**
 * The `<TableFilter>` MDX widget — evidence's `table_filter` ported to our
 * page filters: a trigger opens a column picker, the chosen column opens a
 * type-specific selector (a searchable value checklist for text, a minimum/
 * maximum range for numbers, from/to fields for dates), and Apply writes one
 * condition into the named filter. The filter is URL-persisted like every
 * input, so a reload restores the chips and the narrowed rows; a widget
 * declares the id in `filters` and re-queries under the bound predicate. The
 * column list and value counts come from the named fence's already-loaded
 * result, not a second query.
 *
 * @example
 * <TableFilter id="orders_filter" data="order_detail" columns={["region", "amount"]} />
 * <Table data="order_detail" filters={["region", "orders_filter"]} />
 */
export function TableFilter(props: TableFilterProps): ReactElement | null {
  const face = useFilterFace(props);
  if (face.kind === "disabled") {
    return <DisabledFilter title={face.title} busy={face.busy} />;
  }
  if (face.kind === "error") {
    return <TableError name={face.name} message={face.message} />;
  }
  if (face.kind === "none") return null;
  return <FilterControl face={face} />;
}

/**
 * Resolves the filter's face from the fence's query result: the one hook
 * that decides between a disabled trigger (no page filters, or a pending
 * result), the fence's error, the empty result, an authored column the
 * result cannot serve, and the ready control.
 */
function useFilterFace({
  id,
  data,
  columns,
  title = "Filter",
}: TableFilterProps): FilterFace {
  const result = useQueryResults()[data];
  const filter = usePageFilter<TableFilterState>(
    id,
    {
      column: id,
      serialize: serializeTableFilter,
      deserialize: (raw) => deserializeTableFilter(raw) ?? EMPTY_TABLE_FILTER,
      clause: (_column, value, context) => tableFilterClause(value, context),
    },
    { title, format: (value) => describeFilterState(value, formatTitle) },
  );
  const rows = result?.status === "success" ? result.rows : NO_ROWS;
  const available = useMemo(() => filterableColumns(rows), [rows]);
  const held = filter?.value;
  const reconciled = useMemo(
    () => reconcileTableFilter(held, rows),
    [held, rows],
  );

  // A URL condition the result can no longer serve (a removed column, a
  // changed kind) is dropped once the result's columns are known — never
  // before, or a fresh load would erase a filter it simply has not read yet.
  useEffect(() => {
    if (!filter || result?.status !== "success" || rows.length === 0) return;
    if (serializeTableFilter(reconciled) === serializeTableFilter(held)) return;
    filter.normalize(reconciled);
  }, [filter, result?.status, rows.length, reconciled, held]);

  if (filter === undefined) return { kind: "disabled", title };
  if (result === undefined) {
    return {
      kind: "error",
      name: data,
      message: "no sql fence on this page declares this name",
    };
  }
  if (result.status === "error") {
    return { kind: "error", name: data, message: result.message };
  }
  if (result.status === "loading")
    return { kind: "disabled", title, busy: true };
  if (rows.length === 0) return { kind: "none" };

  const missing =
    columns?.filter(
      (column) => !available.some((entry) => entry.column === column),
    ) ?? [];
  if (missing.length > 0) {
    return {
      kind: "error",
      name: data,
      message: missingColumnsMessage(missing, available),
    };
  }
  const offered =
    columns === undefined
      ? available
      : columns.flatMap((column) =>
          available.filter((entry) => entry.column === column),
        );
  if (offered.length === 0) return { kind: "none" };
  return {
    kind: "ready",
    filter,
    title,
    offered,
    conditions: reconciled.conditions,
    rows,
  };
}

/** The ready face: the trigger, its popover and the applied-condition chips. */
function FilterControl({
  face,
}: {
  readonly face: Extract<FilterFace, { kind: "ready" }>;
}): ReactElement {
  const { filter, title, offered, conditions, rows } = face;
  const trigger = useRef<HTMLButtonElement>(null);
  const controls = useFilterDraft(filter, conditions, trigger);
  const distinct =
    controls.draft === null || controls.draft.column.kind !== "text"
      ? []
      : distinctValues(rows, controls.draft.column.column);
  const shownValues = distinct.filter((entry) =>
    entry.value.toLowerCase().includes(controls.search.trim().toLowerCase()),
  );

  return (
    <div className={ROW}>
      <Popover.Root open={controls.open} onOpenChange={controls.changeOpen}>
        <Popover.Trigger
          ref={trigger}
          aria-label={activeLabel(title, conditions.length)}
          className={cn(
            buttonSurface("ghost"),
            "flex h-7 shrink-0 items-center gap-1.5 px-2 text-xs font-medium",
          )}
        >
          <ListFilterIcon />
          <span>{title}</span>
          {conditions.length > 0 && <ActiveCount count={conditions.length} />}
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Positioner
            align="start"
            sideOffset={4}
            className="z-50 outline-none"
          >
            <Popover.Popup
              aria-label={`${title} columns`}
              className={popupSurface("w-64 overflow-hidden")}
            >
              {controls.draft === null ? (
                <ColumnStep columns={offered} onPick={controls.openColumn} />
              ) : (
                <DraftStep
                  draft={controls.draft}
                  values={shownValues}
                  search={controls.search}
                  onSearch={controls.setSearch}
                  onToggle={controls.toggleValue}
                  onFields={controls.setFields}
                  onClear={controls.clearDraft}
                  onCancel={controls.close}
                  onApply={controls.apply}
                  onBack={controls.back}
                />
              )}
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
      {conditions.map((condition) => (
        <FilterChip
          key={condition.column}
          title={formatTitle(condition.column)}
          display={describeCondition(condition)}
          onRemove={() => controls.removeChip(condition.column)}
        />
      ))}
      {conditions.length > 0 && (
        <button
          type="button"
          onClick={controls.clearAll}
          className="inline-flex h-6 shrink-0 cursor-default items-center rounded-sm px-1.5 text-caption text-brand hover:bg-brand/10 focus-visible:-outline-offset-2"
        >
          Clear all
        </button>
      )}
    </div>
  );
}

interface FilterControls {
  readonly open: boolean;
  readonly draft: FilterDraft | null;
  readonly search: string;
  readonly changeOpen: (open: boolean) => void;
  readonly setSearch: (search: string) => void;
  readonly openColumn: (column: FilterableColumn) => void;
  readonly close: () => void;
  readonly back: () => void;
  readonly apply: () => void;
  readonly clearDraft: () => void;
  readonly toggleValue: (value: string) => void;
  readonly setFields: (patch: Partial<FilterDraft>) => void;
  readonly removeChip: (column: string) => void;
  readonly clearAll: () => void;
}

/** The popover and chip handlers, kept out of the render so each stays small. */
function useFilterDraft(
  filter: Filter<TableFilterState>,
  conditions: readonly ColumnCondition[],
  trigger: RefObject<HTMLButtonElement | null>,
): FilterControls {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<FilterDraft | null>(null);
  const [search, setSearch] = useState("");

  const changeOpen = (next: boolean) => {
    setOpen(next);
    if (next) return;
    setDraft(null);
    setSearch("");
  };
  const close = () => changeOpen(false);
  const openColumn = (column: FilterableColumn) => {
    setSearch("");
    setDraft(
      draftFor(
        column,
        conditions.find((condition) => condition.column === column.column),
      ),
    );
  };
  const apply = () => {
    if (draft === null) return;
    filter.value = setCondition(filter.value, conditionFor(draft));
    close();
  };
  const clearDraft = () => {
    if (draft === null) return;
    setDraft({ ...draft, values: [], min: "", max: "", from: "", to: "" });
  };
  const toggleValue = (value: string) => {
    if (draft === null) return;
    setDraft({ ...draft, values: toggled(draft.values, value) });
  };
  const setFields = (patch: Partial<FilterDraft>) => {
    if (draft !== null) setDraft({ ...draft, ...patch });
  };
  const removeChip = (column: string) => {
    filter.value = removeCondition(filter.value, column);
    trigger.current?.focus();
  };
  const clearAll = () => {
    filter.value = undefined;
    trigger.current?.focus();
  };
  return {
    open,
    draft,
    search,
    changeOpen,
    setSearch,
    openColumn,
    close,
    back: () => {
      setDraft(null);
      setSearch("");
    },
    apply,
    clearDraft,
    toggleValue,
    setFields,
    removeChip,
    clearAll,
  };
}

function ActiveCount({ count }: { readonly count: number }): ReactElement {
  return (
    <span
      aria-hidden="true"
      className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-brand/10 px-1 text-caption text-brand tabular-nums"
    >
      {count}
    </span>
  );
}

/** The trigger before a filter can be built: no provider, or a pending result. */
function DisabledFilter({
  title,
  busy = false,
}: {
  readonly title: string;
  readonly busy?: boolean;
}): ReactElement {
  return (
    <div className={ROW}>
      <Button
        variant="ghost"
        disabled
        aria-busy={busy ? true : undefined}
        className="flex h-7 items-center gap-1.5 px-2 text-xs font-medium"
      >
        <ListFilterIcon />
        {title}
      </Button>
    </div>
  );
}

/** The popover's first step: every column the filter may narrow. */
function ColumnStep({
  columns,
  onPick,
}: {
  readonly columns: readonly FilterableColumn[];
  readonly onPick: (column: FilterableColumn) => void;
}): ReactElement {
  return (
    <div className="flex flex-col py-1">
      <p className="px-3 py-1 text-caption text-muted-foreground-faded">
        Filter by column
      </p>
      {columns.map((column) => (
        <button
          key={column.column}
          type="button"
          aria-label={formatTitle(column.column)}
          onClick={() => onPick(column)}
          className="flex items-center justify-between gap-2 px-3 py-1.5 text-left text-sm hover:bg-accent focus-visible:bg-accent"
        >
          <span className="truncate">{formatTitle(column.column)}</span>
          <span
            aria-hidden="true"
            className="text-caption text-muted-foreground-faded"
          >
            {KIND_LABEL[column.kind]}
          </span>
        </button>
      ))}
    </div>
  );
}

/** The popover's second step: the chosen column's selector and its actions. */
function DraftStep({
  draft,
  values,
  search,
  onSearch,
  onToggle,
  onFields,
  onClear,
  onCancel,
  onApply,
  onBack,
}: {
  readonly draft: FilterDraft;
  readonly values: ReturnType<typeof distinctValues>;
  readonly search: string;
  readonly onSearch: (value: string) => void;
  readonly onToggle: (value: string) => void;
  readonly onFields: (patch: Partial<FilterDraft>) => void;
  readonly onClear: () => void;
  readonly onCancel: () => void;
  readonly onApply: () => void;
  readonly onBack: () => void;
}): ReactElement {
  const title = formatTitle(draft.column.column);
  const text = draft.column.kind === "text";
  return (
    <>
      <StepHeader title={title} onBack={onBack} />
      {text ? (
        <TextValues
          title={title}
          values={values}
          selected={draft.values}
          search={search}
          onSearch={onSearch}
          onToggle={onToggle}
        />
      ) : (
        <RangeFields draft={draft} onFields={onFields} />
      )}
      <StepFooter
        note={text ? `${draft.values.length} selected` : ""}
        invalid={draftInvalid(draft)}
        onClear={onClear}
        onCancel={onCancel}
        onApply={onApply}
      />
    </>
  );
}

function StepHeader({
  title,
  onBack,
}: {
  readonly title: string;
  readonly onBack: () => void;
}): ReactElement {
  return (
    <div className="flex items-center gap-1 border-b border-border px-1.5 py-1">
      <Button variant="icon" aria-label="Back to columns" onClick={onBack}>
        <ChevronLeftIcon />
      </Button>
      <span className="text-sm font-medium">{title}</span>
    </div>
  );
}

/** A text column's value checklist with a client-side search and counts. */
function TextValues({
  title,
  values,
  selected,
  search,
  onSearch,
  onToggle,
}: {
  readonly title: string;
  readonly values: ReturnType<typeof distinctValues>;
  readonly selected: readonly string[];
  readonly search: string;
  readonly onSearch: (value: string) => void;
  readonly onToggle: (value: string) => void;
}): ReactElement {
  const selectedSet = new Set(selected);
  return (
    <>
      <div className="border-b border-border p-2">
        <Input
          type="text"
          value={search}
          onValueChange={onSearch}
          placeholder="Search values"
          aria-label={`Search ${title} values`}
          className="h-7 w-full px-2"
        />
      </div>
      <div className="max-h-56 overflow-auto">
        {values.length === 0 ? (
          <p className="px-3 py-2 text-sm text-muted-foreground-faded">
            No matching values
          </p>
        ) : (
          values.map((entry) => {
            const pressed = selectedSet.has(entry.value);
            return (
              <button
                key={entry.value}
                type="button"
                aria-pressed={pressed}
                onClick={() => onToggle(entry.value)}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-accent focus-visible:bg-accent aria-pressed:bg-accent"
              >
                <span className="min-w-0 flex-1 truncate">{entry.value}</span>
                <span className="text-caption text-muted-foreground-faded tabular-nums">
                  {entry.count}
                </span>
                {pressed && <CheckIcon />}
              </button>
            );
          })
        )}
      </div>
    </>
  );
}

/** A number or date column's two range fields. */
function RangeFields({
  draft,
  onFields,
}: {
  readonly draft: FilterDraft;
  readonly onFields: (patch: Partial<FilterDraft>) => void;
}): ReactElement {
  const date = draft.column.kind === "date";
  const title = formatTitle(draft.column.column);
  return (
    <div className="flex gap-2 p-2">
      <label className="flex-1">
        <span className="mb-1 block text-caption text-muted-foreground-faded">
          {date ? "From" : "Minimum"}
        </span>
        <Input
          type={date ? "date" : "number"}
          aria-label={`${title} ${date ? "from" : "minimum"}`}
          value={date ? draft.from : draft.min}
          onValueChange={(value) =>
            onFields(date ? { from: value } : { min: value })
          }
          placeholder={date ? undefined : "any"}
          className="h-7 w-full px-1.5"
        />
      </label>
      <label className="flex-1">
        <span className="mb-1 block text-caption text-muted-foreground-faded">
          {date ? "To" : "Maximum"}
        </span>
        <Input
          type={date ? "date" : "number"}
          aria-label={`${title} ${date ? "to" : "maximum"}`}
          value={date ? draft.to : draft.max}
          onValueChange={(value) =>
            onFields(date ? { to: value } : { max: value })
          }
          placeholder={date ? undefined : "any"}
          className="h-7 w-full px-1.5"
        />
      </label>
    </div>
  );
}

function StepFooter({
  note,
  invalid,
  onClear,
  onCancel,
  onApply,
}: {
  readonly note: string;
  readonly invalid: boolean;
  readonly onClear: () => void;
  readonly onCancel: () => void;
  readonly onApply: () => void;
}): ReactElement {
  return (
    <div className="flex items-center gap-1 border-t border-border px-2 py-1.5">
      <span className="text-caption text-muted-foreground-faded">{note}</span>
      <div className="ml-auto flex items-center gap-1">
        <Button variant="ghost" onClick={onClear}>
          Clear
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          disabled={invalid}
          onClick={onApply}
          className="bg-primary px-2 py-0.5 text-xs text-primary-foreground hover:bg-primary/90"
        >
          Apply
        </Button>
      </div>
    </div>
  );
}

function activeLabel(title: string, activeCount: number): string {
  return activeCount === 0 ? title : `${title}, ${activeCount} active`;
}

function missingColumnsMessage(
  missing: readonly string[],
  available: readonly FilterableColumn[],
): string {
  const expected =
    available.length === 0
      ? "the result has no filterable column"
      : `expected one of ${available.map((entry) => entry.column).join(", ")}`;
  const named = missing.map((column) => JSON.stringify(column)).join(", ");
  return `column ${named} cannot be filtered; ${expected}`;
}

function draftFor(
  column: FilterableColumn,
  condition: ColumnCondition | undefined,
): FilterDraft {
  return {
    column,
    values: condition?.kind === "text" ? condition.values : [],
    min: condition?.kind === "number" ? textOf(condition.min) : "",
    max: condition?.kind === "number" ? textOf(condition.max) : "",
    from: condition?.kind === "date" ? (condition.from ?? "") : "",
    to: condition?.kind === "date" ? (condition.to ?? "") : "",
  };
}

function conditionFor(draft: FilterDraft): ColumnCondition {
  switch (draft.column.kind) {
    case "text":
      return {
        column: draft.column.column,
        kind: "text",
        values: draft.values,
      };
    case "number":
      return {
        column: draft.column.column,
        kind: "number",
        min: parseBound(draft.min),
        max: parseBound(draft.max),
      };
    case "date":
      return {
        column: draft.column.column,
        kind: "date",
        from: draft.from === "" ? undefined : draft.from,
        to: draft.to === "" ? undefined : draft.to,
      };
  }
}

function draftInvalid(draft: FilterDraft): boolean {
  if (draft.column.kind === "number") {
    const min = parseBound(draft.min);
    const max = parseBound(draft.max);
    return min !== undefined && max !== undefined && min > max;
  }
  if (draft.column.kind === "date") {
    return draft.from !== "" && draft.to !== "" && draft.from > draft.to;
  }
  return false;
}

function toggled(values: readonly string[], value: string): string[] {
  return values.includes(value)
    ? values.filter((held) => held !== value)
    : [...values, value];
}

function parseBound(raw: string): number | undefined {
  if (raw.trim() === "") return undefined;
  const value = Number(raw);
  return Number.isFinite(value) ? value : undefined;
}

function textOf(value: number | undefined): string {
  return value === undefined ? "" : String(value);
}
