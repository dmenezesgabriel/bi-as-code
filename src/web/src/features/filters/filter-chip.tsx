import type { ReactElement } from "react";
import { XIcon } from "../../components/icons";

/**
 * One applied filter's chip: a title, its reader-facing value and a 24 px
 * remove target. Shared by the page `<FilterBar>` and the table filter, so
 * both rows read the same and a chip's accessible name is decided once.
 *
 * @example
 * <FilterChip title="Region" display="is West" onRemove={() => …} />
 */
export function FilterChip({
  title,
  display,
  removeLabel = `Remove ${title} filter`,
  dataKey,
  onRemove,
}: {
  readonly title: string;
  readonly display: string;
  readonly removeLabel?: string;
  /** Keys the remove target for a container's focus handoff; omit when none. */
  readonly dataKey?: string;
  readonly onRemove: () => void;
}): ReactElement {
  return (
    <span className="inline-flex h-6 min-w-0 items-stretch overflow-hidden rounded-sm border border-brand/25 bg-brand/10 text-caption text-brand">
      <span className="sr-only">{`${title}: ${display}`}</span>
      <span aria-hidden="true" className="flex min-w-0 items-center gap-1 px-2">
        <span className="shrink-0 font-medium">{title}</span>
        {display !== "" && <span className="truncate">{display}</span>}
      </span>
      <button
        type="button"
        aria-label={removeLabel}
        {...(dataKey === undefined ? {} : { "data-chip-key": dataKey })}
        onClick={onRemove}
        className="flex size-6 shrink-0 cursor-default items-center justify-center border-l border-brand/20 hover:bg-brand/15 focus-visible:-outline-offset-2"
      >
        <XIcon />
      </button>
    </span>
  );
}
