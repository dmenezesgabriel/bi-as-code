import {
  useCallback,
  useEffect,
  useId,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactElement,
  type Ref,
  type RefObject,
} from "react";
import { cardSurface } from "../../../components/card-surface";
import { Collapsible } from "../../../components/collapsible";
import { ChevronDownIcon } from "../../../components/icons";
import { cn } from "../../../lib/cn";
import type { ChartSelectionEntry, Filters } from "../../filters/filters";
import {
  FilterRoster,
  type FilterChipEntry,
  type FilterRosterSnapshot,
} from "../../filters/filter-roster";
import { FilterRosterProvider } from "../../filters/filter-roster-context";
import { usePageFilters } from "../../filters/page-filters-context";
import { DockedState, PanelState } from "./filter-bar-state";
import type { FilterBarProps } from "./types";
import { useDockedDisclosure } from "./use-docked-disclosure";
import { useDockedDismissal } from "./use-docked-dismissal";
import { useIsAtRest } from "./use-is-at-rest";
import { useRestingHeight } from "./use-resting-height";

// One row: a 24 px trigger (WCAG 2.5.8) with breathing room, well under the
// share of a short viewport a sticky band may cover.
export const DOCKED_ROW_HEIGHT = "2.5rem";

// The opened inputs scroll inside themselves rather than cover more than
// half the viewport: the row above them (2.5rem) and the gap (0.25rem) count.
const OPENED_PANEL_BOUNDS = "max-h-[calc(50dvh-2.75rem)] overflow-y-auto";

/**
 * The `<FilterBar>` MDX widget — evidence's `filter_bar` ported to our
 * chrome: a framed common region that lays filter inputs out as one
 * horizontal bar, sticks it under the page header on scroll (`--dock-top`,
 * default 4rem, clears the `h-12` header; a pane that scrolls on its own
 * sets it lower), and gains a deeper floating face once its rest position
 * leaves the viewport above it (a bar still below the fold keeps its inputs
 * shown). At rest the bar names every applied filter as a removable chip
 * and offers one `Reset all`; a chart selection appears beside them as
 * `Chart · <clause>`, so a gesture that narrows the page is never invisible
 * (Nielsen H1/H3/H6). Docked, the bar is content laid over the page, so it
 * shrinks to a single `Filters` disclosure row (WCAG 2.2 SC 2.4.11: a
 * sticky band must not hide what the reader focuses); the row keeps the
 * chart clauses and `Reset all` in reach, and the inputs open on demand in a
 * card over the page. The inputs stay mounted while hidden, so their
 * selections and option queries survive. Purely visual — the bar stores no
 * filter value and children's `?id=` URL-param writes are untouched.
 *
 * @example
 * <FilterBar>
 *   <Dropdown id="region" data="orders" valueColumn="region" title="Region" />
 *   <Slider id="amount" data="amounts" valueColumn="amount" range title="Amount" />
 * </FilterBar>
 */
export function FilterBar({ children }: FilterBarProps): ReactElement {
  const sentinel = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const resting = useIsAtRest(sentinel, true);
  const { opened, setOpened, panelFocusProps } = useDockedDisclosure(resting);
  const restingHeight = useRestingHeight(bar, resting);
  const collapse = useCallback(() => setOpened(false), [setOpened]);
  const { roster, snapshot } = useInputsRoster();
  const filters = usePageFilters();
  const chartSelections = useChartSelections(filters);
  const resetAll = useCallback(() => filters?.resetAll(), [filters]);
  const { requestFocus, requestResetFocus } = useChipFocusHandoff({
    bar,
    trigger,
    resting,
    snapshot,
    chartSelections,
  });
  const handleResetAll = useCallback(() => {
    resetAll();
    requestResetFocus();
  }, [resetAll, requestResetFocus]);
  useDockedDismissal({ active: !resting && opened, bar, trigger, collapse });
  return (
    <>
      {/* Paper gets the scope, not the controls: a sheet cannot open a
          dropdown, and a report that does not say which filters narrowed it
          misleads. The line is rendered for the screen and hidden by CSS, so
          the browser's own print carries it without a state change. */}
      <div className="hidden print:block">
        <PrintScope chips={snapshot.chips} chartSelections={chartSelections} />
      </div>
      {/* The sentinel's top sits one dock offset above the bar's rest top,
          so it leaves its scroll container exactly when the bar reaches the
          dock line — the floating face fires at the pin moment, never early or
          late. A relative offset, not a negative margin, moves it: a margin
          would collapse with the block above and swallow the page's block
          gap before the bar. It takes no gap of its own either, so its flow
          position is the bar's rest top whatever margin the block above
          leaves. */}
      <div
        ref={sentinel}
        aria-hidden="true"
        className="pointer-events-none relative -top-(--dock-top,4rem) mb-0 h-0 w-0"
      />
      {/* Only paint properties transition: the docked row and the spacer
          below must swap heights in one frame, or the page shifts while the
          box animates. */}
      <Collapsible.Root
        ref={bar}
        data-filter-bar=""
        open={resting || opened}
        onOpenChange={setOpened}
        className={cn(
          "sticky top-(--dock-top,4rem) z-10 transition-[background-color,border-color,box-shadow]",
          resting
            ? cardSurface("card", "px-4 pt-3 pb-2")
            : cardSurface(
                "card",
                "flex items-center gap-2 px-4 shadow-elevation-3",
              ),
        )}
        style={resting ? undefined : { height: DOCKED_ROW_HEIGHT }}
      >
        {!resting && (
          <FiltersTrigger ref={trigger} activeCount={snapshot.activeCount} />
        )}
        {!resting && (
          <DockedState
            chips={snapshot.chips.length}
            chartSelections={chartSelections}
            onResetAll={handleResetAll}
            onFocusAfterClear={requestFocus}
          />
        )}
        <Collapsible.Panel
          keepMounted
          {...panelFocusProps}
          className={cn(
            "flex flex-row flex-wrap items-start gap-4",
            !resting &&
              cn(
                cardSurface(
                  "card",
                  "absolute -inset-x-px top-full mt-1 rounded-md px-4 pt-3 pb-2 shadow-elevation-3",
                ),
                OPENED_PANEL_BOUNDS,
              ),
          )}
        >
          <FilterRosterProvider roster={roster}>
            {children}
            <PanelState
              chips={snapshot.chips}
              chartSelections={chartSelections}
              showChart={resting}
              onResetAll={handleResetAll}
              onFocusAfterClear={requestFocus}
            />
          </FilterRosterProvider>
        </Collapsible.Panel>
      </Collapsible.Root>
      {/* A sticky bar is in flow: the height it gives up when docked is
          held here, so the page below never moves and the sentinel never
          swings back into view. It takes no block gap of its own: the bar's
          gap already sits above it, and a second would open below once the
          spacer has height and its margin stops collapsing. */}
      <div
        aria-hidden="true"
        data-print-hide=""
        className="mb-0"
        style={{ height: resting ? 0 : heightGivenUp(restingHeight) }}
      />
    </>
  );
}

function heightGivenUp(restingHeight: number): string {
  return `max(0px, ${restingHeight}px - ${DOCKED_ROW_HEIGHT})`;
}

/**
 * What a sheet says instead of the filter controls: the applied scope as one
 * line of text. Nothing applied prints nothing — an unfiltered page needs no
 * line saying so.
 *
 * @example
 * <PrintScope chips={[{ id: "region", title: "Region", display: "West", clear }]} chartSelections={[]} />
 * // Filters — Region: West
 */
export function PrintScope({
  chips,
  chartSelections,
}: {
  chips: readonly FilterChipEntry[];
  chartSelections: readonly ChartSelectionEntry[];
}): ReactElement | null {
  if (chips.length === 0 && chartSelections.length === 0) return null;
  const parts = [
    ...chips.map((chip) => `${chip.title}: ${chip.display}`),
    ...chartSelections.map((selection) => `chart: ${selection.text}`),
  ];
  return (
    // A div, not a p: prose styling and its tests read `main p`, and this
    // line is page chrome rather than a paragraph of the page.
    <div
      data-print-scope=""
      className="text-caption text-muted-foreground-faded"
    >
      Filters — {parts.join(" · ")}
    </div>
  );
}

/** The bar's roster of its inputs' filters, and what a chip row reads. */
function useInputsRoster(): {
  roster: FilterRoster;
  snapshot: FilterRosterSnapshot;
} {
  const [roster] = useState(() => new FilterRoster());
  const snapshot = useSyncExternalStore(roster.subscribe, roster.getSnapshot);
  return { roster, snapshot };
}

const NO_CHART_SELECTIONS: readonly ChartSelectionEntry[] = [];

/** The page's chart-sourced clauses, or nothing outside a provider. */
function useChartSelections(
  filters: Filters | undefined,
): readonly ChartSelectionEntry[] {
  const subscribe = useCallback(
    (listener: () => void) => filters?.subscribe(listener) ?? (() => {}),
    [filters],
  );
  const getSnapshot = useCallback(
    () => filters?.chartSelections ?? NO_CHART_SELECTIONS,
    [filters],
  );
  return useSyncExternalStore(subscribe, getSnapshot);
}

/**
 * Keeps keyboard focus in the bar when a chip's remove target disappears.
 * The request is a ref + counter, not state: React 19's lint rejects state
 * set from the effect that reads it, and the counter is the render signal.
 * A stale render (the chip still in the DOM) leaves the request pending
 * for the render that actually removed it.
 */
function useChipFocusHandoff({
  bar,
  trigger,
  resting,
  snapshot,
  chartSelections,
}: {
  bar: RefObject<HTMLElement | null>;
  trigger: RefObject<HTMLButtonElement | null>;
  resting: boolean;
  snapshot: FilterRosterSnapshot;
  chartSelections: readonly ChartSelectionEntry[];
}): {
  requestFocus: (removedKey: string, nextKey: string | null) => void;
  requestResetFocus: () => void;
} {
  const pending = useRef<{ removed: string; next: string | null } | null>(null);
  const resetRequest = useRef(false);
  const [focusTick, bump] = useReducer((count: number) => count + 1, 0);
  const requestFocus = useCallback((removed: string, next: string | null) => {
    pending.current = { removed, next };
    bump();
  }, []);
  const requestResetFocus = useCallback(() => {
    resetRequest.current = true;
    bump();
  }, []);
  useEffect(() => {
    if (resetRequest.current) {
      resetRequest.current = false;
      focusFallback(bar.current, trigger.current, resting);
      return;
    }
    const request = pending.current;
    if (!request) return;
    if (findChip(bar.current, request.removed)) return;
    pending.current = null;
    const target = request.next ? findChip(bar.current, request.next) : null;
    if (target) {
      target.focus();
      return;
    }
    focusFallback(bar.current, trigger.current, resting);
  }, [focusTick, bar, trigger, resting, snapshot, chartSelections]);
  return { requestFocus, requestResetFocus };
}

/** The remove target carrying a chip's key, without interpolating a selector. */
function findChip(
  barElement: HTMLElement | null,
  key: string,
): HTMLElement | null {
  const targets =
    barElement?.querySelectorAll<HTMLElement>("[data-chip-key]") ?? [];
  return [...targets].find((target) => target.dataset.chipKey === key) ?? null;
}

/** The stable place to land when the removed chip had no neighbour. */
function focusFallback(
  barElement: HTMLElement | null,
  trigger: HTMLButtonElement | null,
  resting: boolean,
): void {
  const reset = barElement?.querySelector<HTMLElement>("[data-reset-all]");
  if (reset) {
    reset.focus();
    return;
  }
  if (!resting) {
    trigger?.focus();
    return;
  }
  barElement
    ?.querySelector<HTMLElement>(
      "input:not([type='hidden']), button, [role='combobox'], [role='switch'], [role='slider']",
    )
    ?.focus();
}

function FiltersTrigger({
  ref,
  activeCount,
}: {
  ref: Ref<HTMLButtonElement>;
  activeCount: number;
}): ReactElement {
  const labelId = useId();
  const countId = useId();
  // The count is the button's description, not part of its name: the name
  // stays `Filters` whatever the page's state, and a screen reader still
  // announces "2 active" after it.
  return (
    <Collapsible.Trigger
      ref={ref}
      aria-labelledby={labelId}
      aria-describedby={activeCount > 0 ? countId : undefined}
      className="group flex min-h-6 shrink-0 cursor-pointer items-center gap-0.5 text-sm text-label hover:text-foreground"
    >
      <ChevronDownIcon className="shrink-0 -rotate-90 transition-transform group-data-panel-open:rotate-0" />
      <span id={labelId}>Filters</span>
      {activeCount > 0 && (
        <ActiveCount id={countId} activeCount={activeCount} />
      )}
    </Collapsible.Trigger>
  );
}

// Two faces of one number: the dot-separated figure for the eye, and one
// whole phrase for the description — assistive technology joins sibling
// inline nodes without the space between them.
function ActiveCount({
  id,
  activeCount,
}: {
  id: string;
  activeCount: number;
}): ReactElement {
  return (
    <span id={id} className="ml-1 tabular-nums">
      <span aria-hidden="true">· {activeCount}</span>
      <span className="sr-only">{`${activeCount} active`}</span>
    </span>
  );
}
