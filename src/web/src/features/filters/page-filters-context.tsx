import {
  createContext,
  useContext,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { FilterUrlPort } from "./filter-url-port";
import { Filters, type FilterSeed } from "./filters";

/**
 * Page-scoped filter collection: one `Filters` instance per provider mount,
 * seeded from the URL at construction. Remounting on navigation re-seeds —
 * filters are page-local, as in evidence. The port is the only browser
 * boundary; tests inject `FakeFilterUrlPort`.
 */
const PageFiltersContext = createContext<Filters | undefined>(undefined);

/**
 * @example
 * <FiltersProvider port={browserFilterUrlPort} onHeldParamsChange={setHeld}>
 *   <Content components={mdxComponents} />
 * </FiltersProvider>
 */
export function FiltersProvider({
  port,
  onHeldParamsChange,
  navigationKey,
  children,
}: {
  port: FilterUrlPort;
  /** Called with `Filters.heldParams()` whenever it changes, for `{{params.*}}`. */
  onHeldParamsChange?: (params: Readonly<Record<string, unknown>>) => void;
  /** Changes on every in-app navigation; each change re-reads the URL into the filters. */
  navigationKey?: string;
  children: ReactNode;
}) {
  const [filters] = useState(() => new Filters(port));
  useSyncOnNavigation(filters, navigationKey);
  useHeldParamsReport(filters, onHeldParamsChange);
  return (
    <PageFiltersContext.Provider value={filters}>
      {children}
    </PageFiltersContext.Provider>
  );
}

/** The page's filters, or `undefined` outside a provider — callers degrade to unfiltered. */
export function usePageFilters(): Filters | undefined {
  return useContext(PageFiltersContext);
}

/**
 * A subtree's view of the page's filters: the seeded ids hold the scope's
 * values, every other id is the page's own, and a widget inside re-queries
 * under both. One instance per seed set, so a re-render that rebuilds an
 * equal `seeds` object never re-queries the subtree. Outside a page
 * provider it renders its children unfiltered, as `usePageFilters` degrades.
 *
 * @example
 * <ScopedFiltersProvider seeds={{ by_region: { column: "region", initialValue: "West" } }}>
 *   <Content components={mdxComponents} />
 * </ScopedFiltersProvider>
 */
export function ScopedFiltersProvider({
  seeds,
  children,
}: {
  seeds: Readonly<Record<string, FilterSeed>>;
  children: ReactNode;
}) {
  const parent = usePageFilters();
  const scope = useScopedFilters(parent, seeds);
  if (!scope) return <>{children}</>;
  return (
    <PageFiltersContext.Provider value={scope}>
      {children}
    </PageFiltersContext.Provider>
  );
}

interface ScopeCache {
  parent: Filters;
  seeds: Readonly<Record<string, FilterSeed>>;
  scope: Filters;
}

/** The scope for a seed set, rebuilt only when the parent or a seed's column/value changes. */
function useScopedFilters(
  parent: Filters | undefined,
  seeds: Readonly<Record<string, FilterSeed>>,
): Filters | undefined {
  // Adjusting this state during render is React's own "derive from props"
  // pattern: it re-renders before committing, and the scope it keeps is the
  // same object both passes return, so the subtree never sees two.
  const [cache, setCache] = useState<ScopeCache | undefined>(undefined);
  if (!parent) return undefined;
  if (cache?.parent === parent && seedsEqual(cache.seeds, seeds)) {
    return cache.scope;
  }
  const scope = parent.scoped(seeds);
  setCache({ parent, seeds: { ...seeds }, scope });
  return scope;
}

/** Same ids, columns and values — `Object.is`, so a `NaN` value stays stable too. */
function seedsEqual(
  left: Readonly<Record<string, FilterSeed>>,
  right: Readonly<Record<string, FilterSeed>>,
): boolean {
  const ids = Object.keys(left);
  if (ids.length !== Object.keys(right).length) return false;
  return ids.every((id) => {
    const a = left[id]!;
    const b = right[id];
    return (
      b !== undefined &&
      a.column === b.column &&
      Object.is(a.initialValue, b.initialValue)
    );
  });
}

/**
 * Reports `filters.heldParams()` out of the provider. The first read runs
 * after the commit, so values the inputs seeded while rendering are in it
 * — a report from inside a child's render would update another component
 * mid-render. An unchanged serialization stays quiet, so a consumer that
 * re-interpolates on a new object never churns; nothing held reports
 * nothing, matching the consumer's empty start.
 */
function useHeldParamsReport(
  filters: Filters,
  onChange: ((params: Readonly<Record<string, unknown>>) => void) | undefined,
) {
  const emit = useEffectEvent((params: Readonly<Record<string, unknown>>) =>
    onChange?.(params),
  );
  useEffect(() => {
    let lastKey = "{}";
    const report = () => {
      const params = filters.heldParams();
      const key = JSON.stringify(params);
      if (key === lastKey) return;
      lastKey = key;
      emit(params);
    };
    report();
    return filters.subscribe(report);
  }, [filters]);
}

/** The constructor already seeded from the URL, so the first run is skipped. */
function useSyncOnNavigation(
  filters: Filters,
  navigationKey: string | undefined,
) {
  const previous = useRef(navigationKey);
  useEffect(() => {
    if (previous.current === navigationKey) return;
    previous.current = navigationKey;
    filters.syncFromUrl();
  }, [filters, navigationKey]);
}
