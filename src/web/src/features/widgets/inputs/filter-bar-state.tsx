import type { ReactElement } from "react";
import { XIcon } from "../../../components/icons";
import type { ChartSelectionEntry } from "../../filters/filters";
import type { FilterChipEntry } from "../../filters/filter-roster";

/** A chip with the client-side key its remove target and focus handoff use. */
interface KeyedChip extends FilterChipEntry {
  readonly key: string;
}

/** The order one chip's remove hands focus to: the next, then the previous. */
function neighbourKey(
  entries: readonly { readonly key: string }[],
  index: number,
): string | null {
  return entries[index + 1]?.key ?? entries[index - 1]?.key ?? null;
}

/** The bar's resting chip row: every applied filter, chart clauses and reset. */
export function PanelState({
  chips,
  chartSelections,
  showChart,
  onResetAll,
  onFocusAfterClear,
}: {
  chips: readonly FilterChipEntry[];
  chartSelections: readonly ChartSelectionEntry[];
  showChart: boolean;
  onResetAll: () => void;
  onFocusAfterClear: (removedKey: string, nextKey: string | null) => void;
}): ReactElement | null {
  if (chips.length === 0 && (!showChart || chartSelections.length === 0)) {
    return null;
  }
  const keyed: KeyedChip[] = chips.map((chip) => ({
    ...chip,
    key: `chip:${chip.id}`,
  }));
  return (
    <div
      role="group"
      aria-label="Applied filters"
      className="flex w-full flex-wrap items-center gap-2"
    >
      {keyed.map((chip, index) => (
        <FilterChipView
          key={chip.key}
          chip={chip}
          onRemove={() => {
            chip.clear();
            onFocusAfterClear(chip.key, neighbourKey(keyed, index));
          }}
        />
      ))}
      {showChart &&
        chartSelections.map((selection, index) => (
          <ChartSelectionChip
            key={selection.key}
            selection={selection}
            onClear={() => {
              selection.clear();
              onFocusAfterClear(
                selection.key,
                neighbourKey(chartSelections, index),
              );
            }}
          />
        ))}
      {showChart && <ResetAllButton onReset={onResetAll} />}
    </div>
  );
}

/** The docked row's state: chart clauses and the page-level reset stay in reach. */
export function DockedState({
  chips,
  chartSelections,
  onResetAll,
  onFocusAfterClear,
}: {
  chips: number;
  chartSelections: readonly ChartSelectionEntry[];
  onResetAll: () => void;
  onFocusAfterClear: (removedKey: string, nextKey: string | null) => void;
}): ReactElement | null {
  if (chips + chartSelections.length === 0) return null;
  return (
    <div
      role="group"
      aria-label="Page filters"
      className="flex min-w-0 flex-1 items-center justify-end gap-2"
    >
      <div className="flex min-w-0 items-center gap-1.5 overflow-x-auto">
        {chartSelections.map((selection, index) => (
          <ChartSelectionChip
            key={selection.key}
            selection={selection}
            onClear={() => {
              selection.clear();
              onFocusAfterClear(
                selection.key,
                neighbourKey(chartSelections, index),
              );
            }}
          />
        ))}
      </div>
      <ResetAllButton onReset={onResetAll} />
    </div>
  );
}

/** One applied input: label, value and a 24 px remove target. */
function FilterChipView({
  chip,
  onRemove,
}: {
  chip: KeyedChip;
  onRemove: () => void;
}): ReactElement {
  return (
    <span className="inline-flex h-6 min-w-0 items-stretch overflow-hidden rounded-sm border border-brand/25 bg-brand/10 text-caption text-brand">
      <span className="sr-only">{`${chip.title}: ${chip.display}`}</span>
      <span aria-hidden="true" className="flex min-w-0 items-center gap-1 px-2">
        <span className="shrink-0 font-medium">{chip.title}</span>
        {chip.display !== "" && (
          <span className="truncate">{chip.display}</span>
        )}
      </span>
      <button
        type="button"
        aria-label={`Remove ${chip.title} filter`}
        data-chip-key={chip.key}
        onClick={onRemove}
        className="flex size-6 shrink-0 cursor-default items-center justify-center border-l border-brand/20 hover:bg-brand/15 focus-visible:-outline-offset-2"
      >
        <XIcon />
      </button>
    </span>
  );
}

/** One chart-sourced clause, named and clearable in one click. */
function ChartSelectionChip({
  selection,
  onClear,
}: {
  selection: ChartSelectionEntry;
  onClear: () => void;
}): ReactElement {
  return (
    <span className="inline-flex h-6 min-w-0 items-stretch overflow-hidden rounded-sm border border-brand/25 bg-brand/10 text-caption text-brand">
      <span className="sr-only">{`Chart selection: ${selection.text}`}</span>
      <span
        aria-hidden="true"
        className="flex min-w-0 items-center truncate px-2"
      >
        {`Chart · ${selection.text}`}
      </span>
      <button
        type="button"
        aria-label={`Clear chart selection ${selection.text}`}
        data-chip-key={selection.key}
        onClick={onClear}
        className="flex size-6 shrink-0 cursor-default items-center justify-center border-l border-brand/20 hover:bg-brand/15 focus-visible:-outline-offset-2"
      >
        <XIcon />
      </button>
    </span>
  );
}

function ResetAllButton({ onReset }: { onReset: () => void }): ReactElement {
  return (
    <button
      type="button"
      data-reset-all=""
      onClick={onReset}
      className="inline-flex h-6 shrink-0 cursor-default items-center rounded-sm px-1.5 text-caption text-brand hover:bg-brand/10 focus-visible:-outline-offset-2"
    >
      Reset all
    </button>
  );
}
