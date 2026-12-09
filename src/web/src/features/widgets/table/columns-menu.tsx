import { useEffect, useRef, useState, type ReactElement } from "react";
import { Button } from "../../../components/button";
import { buttonSurface } from "../../../components/button-surface";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  Columns3Icon,
  GripVerticalIcon,
} from "../../../components/icons";
import { Popover } from "../../../components/popover";
import { popupSurface } from "../../../components/popup-surface";
import { cn } from "../../../lib/cn";
import type { TableColumn } from "./types";

/**
 * Everything the footer's `Columns` popover needs: the columns it lists, the
 * reader's full order and hidden set, and one callback per move. The table
 * owns the layout; this component only names the gestures.
 */
export interface ColumnsMenuProps {
  readonly columns: readonly TableColumn[];
  readonly order: readonly string[];
  readonly hidden: readonly string[];
  /** True when the layout differs from the authored columns in any way. */
  readonly isCustom: boolean;
  readonly onToggle: (id: string) => void;
  readonly onMove: (id: string, toIndex: number) => void;
  /** Shows every column, or hides every column when all are shown. */
  readonly onToggleAll: () => void;
  readonly onReset: () => void;
}

/**
 * The footer's column-layout menu, mirroring Streamlit's
 * `Show/hide columns`: a `Select all` checkbox over one checkbox per
 * column, each row draggable and also movable with arrow buttons so the
 * order is reachable from the keyboard. `Reset` returns the table to the
 * authored columns, order and widths in one click. The trigger carries a
 * count while any column is hidden, so a reader can see a table is narrowed
 * without opening the menu.
 *
 * @example
 * <ColumnsMenu columns={columns} order={layout.order} hidden={layout.hidden}
 *   isCustom onToggle={…} onMove={…} onToggleAll={…} onReset={…} />
 */
export function ColumnsMenu({
  columns,
  order,
  hidden,
  isCustom,
  onToggle,
  onMove,
  onToggleAll,
  onReset,
}: ColumnsMenuProps): ReactElement {
  const [dragging, setDragging] = useState<string | null>(null);
  const byId = new Map(columns.map((column) => [column.id, column]));
  const hiddenIds = new Set(hidden);
  const allShown = hidden.length === 0;
  const someShown = hidden.length < order.length;

  const dropOn = (index: number): void => {
    if (dragging !== null) onMove(dragging, index);
    setDragging(null);
  };

  return (
    <Popover.Root>
      <Popover.Trigger
        aria-label="Columns"
        className={cn(
          buttonSurface("ghost"),
          "flex h-7 shrink-0 items-center gap-1.5 px-2 text-xs font-medium",
        )}
      >
        <Columns3Icon />
        <span>Columns</span>
        {!allShown && (
          <span
            aria-hidden
            className="rounded-full bg-accent px-1.5 text-xs leading-4 text-accent-foreground"
          >
            {hidden.length}
          </span>
        )}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner
          align="end"
          sideOffset={4}
          className="z-50 outline-none"
        >
          <Popover.Popup
            aria-label="Table columns"
            className={popupSurface("w-64 overflow-hidden p-1")}
          >
            <div className="flex items-center justify-between px-1 py-0.5">
              <span className="text-xs font-medium">Columns</span>
              <Button
                className="h-6 px-1.5 text-xs"
                disabled={!isCustom}
                onClick={onReset}
              >
                Reset
              </Button>
            </div>
            <SelectAllRow
              allShown={allShown}
              someShown={someShown}
              onToggleAll={onToggleAll}
            />
            <ul className="mt-0.5">
              {order.map((id, index) => {
                const column = byId.get(id);
                if (column === undefined) return null;
                const shown = !hiddenIds.has(id);
                return (
                  <li
                    key={id}
                    draggable
                    onDragStart={() => setDragging(id)}
                    onDragEnd={() => setDragging(null)}
                    onDragOver={(event) => {
                      if (dragging !== null) event.preventDefault();
                    }}
                    onDrop={(event) => {
                      event.preventDefault();
                      dropOn(index);
                    }}
                    className={cn(
                      "flex items-center gap-1 rounded-sm px-1 py-0.5",
                      dragging === id && "opacity-40",
                    )}
                  >
                    <GripVerticalIcon className="shrink-0 text-muted-foreground-faded" />
                    <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-xs">
                      <input
                        type="checkbox"
                        aria-label={column.title}
                        checked={shown}
                        className="size-3.5 shrink-0 accent-brand"
                        onChange={() => onToggle(id)}
                      />
                      <span className="truncate">{column.title}</span>
                    </label>
                    <Button
                      variant="icon"
                      aria-label={`Move ${column.title} up`}
                      title={`Move ${column.title} up`}
                      disabled={index === 0}
                      onClick={() => onMove(id, index - 1)}
                    >
                      <ArrowUpIcon size={12} />
                    </Button>
                    <Button
                      variant="icon"
                      aria-label={`Move ${column.title} down`}
                      title={`Move ${column.title} down`}
                      disabled={index === order.length - 1}
                      onClick={() => onMove(id, index + 1)}
                    >
                      <ArrowDownIcon size={12} />
                    </Button>
                  </li>
                );
              })}
            </ul>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

/**
 * `Select all`: checked when every column shows, indeterminate while some
 * are hidden. Toggling from either state reverses it — all shown hides all,
 * anything hidden shows all.
 */
function SelectAllRow({
  allShown,
  someShown,
  onToggleAll,
}: {
  allShown: boolean;
  someShown: boolean;
  onToggleAll: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);

  // `indeterminate` has no HTML attribute; the DOM property is the only way.
  useEffect(() => {
    if (input.current !== null) {
      input.current.indeterminate = someShown && !allShown;
    }
  }, [allShown, someShown]);

  return (
    <label className="flex cursor-pointer items-center gap-2 border-b border-border px-1 py-1 text-xs font-medium">
      <input
        ref={input}
        type="checkbox"
        aria-label="Select all columns"
        checked={allShown}
        className="size-3.5 shrink-0 accent-brand"
        onChange={onToggleAll}
      />
      <span>Select all</span>
    </label>
  );
}
