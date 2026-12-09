import {
  useRef,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { cn } from "../../../lib/cn";
import {
  COLUMN_WIDTH_STEP,
  MAX_COLUMN_WIDTH,
  MIN_COLUMN_WIDTH,
} from "./column-layout";

/** What a divider reports while it is being dragged or nudged. */
export interface ColumnDividerProps {
  readonly title: string;
  readonly width: number | undefined;
  /** The shown columns, in header order, so a measurement can name them. */
  readonly ids: readonly string[];
  /** Freezes every shown column at its current pixel width. */
  readonly onSeed: (measured: Readonly<Record<string, number>>) => void;
  readonly onResize: (width: number) => void;
  readonly onReset: () => void;
}

/**
 * The resize divider at a header's right edge: a focusable `separator` that
 * drags with the pointer and nudges with `ArrowLeft`/`ArrowRight`, so a
 * keyboard reader resizes without a mouse. `Home` (or a double click)
 * returns the column to automatic width. The first drag measures every
 * header and seeds them all, so only the dragged edge moves instead of auto
 * layout reflowing the neighbours.
 *
 * @example
 * <ColumnDivider title="Amount" width={layout.widths.amount} ids={ids}
 *   onSeed={seed} onResize={resize} onReset={reset} />
 */
export function ColumnDivider({
  title,
  width,
  ids,
  onSeed,
  onResize,
  onReset,
}: ColumnDividerProps) {
  const drag = useRef<{ startX: number; startWidth: number } | null>(null);

  const begin = (event: ReactPointerEvent<HTMLSpanElement>): void => {
    const header = event.currentTarget.parentElement;
    if (header === null) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    drag.current = {
      startX: event.clientX,
      startWidth: width ?? measuredWidth(header),
    };
    onSeed(measureHeaders(header, ids));
  };

  const move = (event: ReactPointerEvent<HTMLSpanElement>): void => {
    const started = drag.current;
    if (started === null) return;
    onResize(started.startWidth + (event.clientX - started.startX));
  };

  const end = (): void => {
    drag.current = null;
  };

  const onKeyDown = (event: KeyboardEvent<HTMLSpanElement>): void => {
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault();
      const step =
        event.key === "ArrowRight" ? COLUMN_WIDTH_STEP : -COLUMN_WIDTH_STEP;
      onResize((width ?? MIN_COLUMN_WIDTH) + step);
      return;
    }
    if (event.key === "Home") {
      event.preventDefault();
      onReset();
    }
  };

  return (
    <span
      role="separator"
      aria-orientation="vertical"
      aria-label={`Resize ${title} column`}
      aria-valuemin={MIN_COLUMN_WIDTH}
      aria-valuemax={MAX_COLUMN_WIDTH}
      aria-valuenow={width}
      tabIndex={0}
      title={`Drag or use the arrow keys to resize ${title}`}
      onPointerDown={begin}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      onKeyDown={onKeyDown}
      onDoubleClick={onReset}
      className={cn(
        "absolute inset-y-0 right-0 z-10 w-1.5 cursor-col-resize touch-none select-none",
        "before:absolute before:inset-y-1 before:right-0 before:w-px before:bg-transparent",
        "hover:before:bg-border-strong focus-visible:outline-none focus-visible:before:bg-brand",
      )}
    />
  );
}

/** The header's rendered width, or the clamp floor where layout is absent. */
function measuredWidth(header: HTMLElement): number {
  const width = header.getBoundingClientRect().width;
  return width > 0 ? width : MIN_COLUMN_WIDTH;
}

/** Every shown header's current pixel width, keyed by column id. */
function measureHeaders(
  header: HTMLElement,
  ids: readonly string[],
): Record<string, number> {
  const table = header.closest("table");
  const headers =
    table === null ? [] : Array.from(table.querySelectorAll("thead th"));
  const measured: Record<string, number> = {};
  headers.forEach((th, index) => {
    const id = ids[index];
    if (id !== undefined) measured[id] = th.getBoundingClientRect().width;
  });
  return measured;
}
