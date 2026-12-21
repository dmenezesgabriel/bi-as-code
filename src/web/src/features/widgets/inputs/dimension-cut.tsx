import type { ReactElement } from "react";
import { Skeleton } from "../../../components/skeleton";
import { cn } from "../../../lib/cn";
import { formatTitle } from "../table/format-title";
import { formatValue } from "../value/format";
import type { DimensionGridBar } from "./dimension-grid-model";

/** The body one column renders: its values, its failure, or its rows in flight. */
export type DimensionCutState =
  | { readonly kind: "loading" }
  | { readonly kind: "error"; readonly message: string }
  | { readonly kind: "values"; readonly bars: readonly DimensionGridBar[] };

/** What one dimension's column draws and how it answers a reader. */
export interface DimensionCutProps {
  readonly dimension: string;
  readonly state: DimensionCutState;
  /** Values already picked here, drawn pressed and kept clearable. */
  readonly picked: readonly string[];
  /** A measure in the reader's format code (`usd`, `pct1`, …). */
  readonly fmt?: string;
  readonly onToggle: (dimension: string, pick: string) => void;
  readonly onClear: (dimension: string) => void;
}

/** Skeleton rows a loading column reserves. */
const LOADING_ROWS = 4;

/**
 * The measure's format when the page names none — whole numbers, as the
 * table's own numeric cells default (`table-columns.ts`): the grid's default
 * measure is `count(*)`, and a count is never `8.00`.
 */
const DEFAULT_METRIC_FMT = "num0";

/**
 * One dimension's column: its title, a clear affordance once anything is
 * picked, and one bar per value scaled to this column's own top measure. The
 * column keeps its title while its values re-query, so a reader always knows
 * which dimension the rows belong to.
 *
 * @example
 * <DimensionCut dimension="region" state={{ kind: "values", bars }} picked={["West"]} onToggle={toggle} onClear={clear} />
 */
export function DimensionCut({
  dimension,
  state,
  picked,
  fmt,
  onToggle,
  onClear,
}: DimensionCutProps): ReactElement {
  const title = formatTitle(dimension);
  return (
    <div
      role="group"
      aria-label={title}
      className="w-full sm:w-1/5 sm:min-w-32"
    >
      <div className="flex items-center justify-between gap-2 border-b border-border pb-1">
        <span className="truncate text-xs font-medium" title={dimension}>
          {title}
        </span>
        <ClearButton
          title={title}
          onClick={() => onClear(dimension)}
          hidden={picked.length === 0}
        />
      </div>
      <ColumnBody
        dimension={dimension}
        state={state}
        picked={picked}
        fmt={fmt}
        onToggle={onToggle}
      />
    </div>
  );
}

/**
 * A column's Clear. Always rendered, hidden while nothing is picked: a header
 * that grew a row taller when it gained the button would sit its values lower
 * than a neighbour's and shift the page below on the first pick.
 */
function ClearButton({
  title,
  onClick,
  hidden,
}: {
  readonly title: string;
  readonly onClick: () => void;
  readonly hidden: boolean;
}): ReactElement {
  return (
    <button
      type="button"
      className={cn(
        "shrink-0 py-1 text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground",
        hidden && "invisible",
      )}
      aria-label={`Clear ${title}`}
      onClick={onClick}
    >
      Clear
    </button>
  );
}

/** The column's body: its values, its failure, its skeletons, or the word for having none. */
function ColumnBody({
  dimension,
  state,
  picked,
  fmt,
  onToggle,
}: Omit<DimensionCutProps, "onClear">): ReactElement {
  if (state.kind === "loading") {
    return (
      <span className="block py-1">
        {Array.from({ length: LOADING_ROWS }, (_, index) => (
          <Skeleton key={index} className="my-1.5 h-3.5" />
        ))}
      </span>
    );
  }
  if (state.kind === "error") {
    return (
      <p role="alert" className="py-2 text-xs text-destructive-foreground">
        {state.message}
      </p>
    );
  }
  if (state.bars.length === 0) {
    return (
      <p className="py-2 text-center text-xs text-muted-foreground-faded">
        No values
      </p>
    );
  }
  const pickedSet = new Set(picked);
  return (
    <ul className="py-1">
      {state.bars.map((bar) => (
        <li key={bar.value}>
          <DimensionRow
            bar={bar}
            selected={pickedSet.has(bar.value)}
            fmt={fmt}
            onToggle={() => onToggle(dimension, bar.value)}
          />
        </li>
      ))}
    </ul>
  );
}

/** One value: its bar, its text and its measure, as one pressed-state button. */
function DimensionRow({
  bar,
  selected,
  fmt,
  onToggle,
}: {
  readonly bar: DimensionGridBar;
  readonly selected: boolean;
  readonly fmt?: string;
  readonly onToggle: () => void;
}): ReactElement {
  return (
    <button
      type="button"
      aria-pressed={selected}
      title={bar.value}
      onClick={onToggle}
      className={cn(
        "relative flex w-full items-center justify-between gap-2 px-1 py-1 text-left text-xs",
        "hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary",
        selected && "font-medium text-primary",
      )}
    >
      <span
        data-bar
        aria-hidden="true"
        className={cn(
          "absolute inset-y-0 left-0",
          selected ? "bg-primary/25" : "bg-muted",
        )}
        style={{ width: `${bar.share * 100}%` }}
      />
      <span className="relative min-w-0 flex-1 truncate">{bar.value}</span>
      <span className="relative shrink-0 tabular-nums text-muted-foreground">
        {formatValue(bar.metric, fmt ?? DEFAULT_METRIC_FMT)}
      </span>
    </button>
  );
}
