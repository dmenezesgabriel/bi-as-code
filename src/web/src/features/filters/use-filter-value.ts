import { useCallback, useState, useSyncExternalStore } from "react";
import { usePageFilters } from "./page-filters-context";
import { assertNotReservedSearchKey } from "./reserved-search-keys";

/**
 * The value a page filter holds, read plainly: the filter is ensured into
 * the page's collection during render (so a URL-seeded or `initialValue`
 * value is there on the first paint) and the caller re-renders whenever the
 * value changes. Nothing is enlisted in the enclosing filter roster — a
 * reader that branches or repeats a section owns no chip. `undefined` when
 * the id holds nothing, and outside a `FiltersProvider`, where
 * `usePageFilters` degrades to unfiltered. Throws on a URL key the app owns
 * (`edit`, `lang`), which no page filter may take.
 *
 * @example
 * const channel = useFilterValue("channel");
 * holdsFilterValue(channel); // false until the reader picks one
 */
export function useFilterValue(id: string): unknown {
  assertNotReservedSearchKey(id);
  const filters = usePageFilters();
  // As in `usePageFilter`: ensure once, so the value the constructor read
  // from the URL is the snapshot of the first render.
  const [filter] = useState(() => filters?.ensure<unknown>(id));
  const subscribe = useCallback(
    (notify: () => void) => filter?.subscribe(notify) ?? (() => {}),
    [filter],
  );
  const getSnapshot = useCallback(() => filter?.getSnapshot(), [filter]);
  return useSyncExternalStore(subscribe, getSnapshot);
}
