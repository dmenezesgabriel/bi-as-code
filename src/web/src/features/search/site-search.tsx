import { Link } from "@tanstack/react-router";
import {
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
} from "react";
import { Autocomplete } from "../../components/autocomplete";
import { fieldBox } from "../../components/field-surface";
import { usePageLanguage } from "../chrome/page-language";
import { useWebMcpSearchTools } from "../webmcp/webmcp-search-tools";
import type {
  LoadPageSearchDocuments,
  PageIndexState,
  PageSearchResult,
} from "./types";
import { searchShortcutLabel } from "./shortcut-label";
import { usePageIndex } from "./use-page-index";
import { useSearchShortcut } from "./use-search-shortcut";

/**
 * The sidebar's search box: typing lists the pages whose title, text or
 * keywords match, ranked, in place under the box; a click, or Enter on the
 * highlighted result (the first, until the arrows move it), opens the page.
 * `/` or ⌘K / Ctrl-K focuses the box after `onReveal` makes it visible;
 * Escape clears it, then leaves it. `onSearchingChange` reports when a
 * query starts and ends, so the host can hide what the results replace.
 * The documents load on first focus through `loadDocuments`; the box
 * searches those in the page's language, and follows their updates. It also
 * registers the `search_pages` WebMCP tool, which types into this box and
 * answers what it ranks.
 *
 * @example
 * <SiteSearch loadDocuments={documents.load} onNavigate={closeDrawer} onReveal={openDrawer} onSearchingChange={setSearching} />
 */
export function SiteSearch({
  loadDocuments,
  onNavigate,
  onReveal,
  onSearchingChange,
}: {
  loadDocuments: LoadPageSearchDocuments;
  onNavigate: () => void;
  onReveal: () => void;
  onSearchingChange: (searching: boolean) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  useSearchShortcut(inputRef, onReveal);
  const shortcut = useShortcutLabel();
  const { query, searching, changeQuery } = useSearchQuery(onSearchingChange);
  const { state, prepare, find } = usePageIndex(
    loadDocuments,
    usePageLanguage(),
  );
  useWebMcpSearchTools((text) => {
    changeQuery(text);
    // A blank query clears the box, the Escape a reader presses; loading the
    // documents to search nothing would download them for no result.
    return isQuery(text) ? find(text) : Promise.resolve([]);
  });
  const results = useMemo(
    () =>
      state.status === "ready" && searching ? state.index.search(query) : [],
    [state, query, searching],
  );
  const open = (result: PageSearchResult) => {
    changeQuery("");
    onNavigate();
    return result;
  };

  return (
    <div className="px-3 pb-2">
      <Autocomplete.Root
        inline
        open={searching}
        mode="none"
        autoHighlight="always"
        items={results}
        value={query}
        onValueChange={changeQuery}
        itemToStringValue={(result: PageSearchResult) => result.title}
      >
        <div className="relative">
          <Autocomplete.Input
            ref={inputRef}
            type="search"
            placeholder="Search"
            aria-label="Search pages"
            aria-keyshortcuts="/ Control+K Meta+K"
            onFocus={prepare}
            onKeyDown={(event) => {
              prepare();
              if (event.key === "Escape") escape(event, query, changeQuery);
            }}
            className={fieldBox(
              "h-8 w-full px-2 pr-16 placeholder:text-muted-foreground-faded",
            )}
          />
          {/* The input's `aria-keyshortcuts` names the keys for assistive
              tech, so the badge is visual only. It sits at the right edge
              where the eye looks for the command it starts, and the narrow
              drawer drops it below `sm` where space is scarcest. */}
          <kbd
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 right-1.5 hidden h-5 -translate-y-1/2 items-center rounded-sm border border-border bg-muted px-1.5 font-mono text-caption text-muted-foreground-faded sm:inline-flex"
          >
            {shortcut}
          </kbd>
        </div>
        <Autocomplete.Status className="px-2 pt-1.5 text-xs text-muted-foreground empty:hidden">
          {searching ? searchStatusMessage(state, results.length) : ""}
        </Autocomplete.Status>
        {searching && <SearchResults onOpen={open} />}
      </Autocomplete.Root>
    </div>
  );
}

const NO_NOTIFICATIONS = () => () => {};

/**
 * The badge's label. A page's platform cannot change under it, so the
 * external store has no notification source; reading `navigator.platform`
 * through `useSyncExternalStore` keeps the browser global out of render and
 * gives the server snapshot the fallback chord.
 */
function useShortcutLabel(): string {
  return useSyncExternalStore(
    NO_NOTIFICATIONS,
    () => searchShortcutLabel(navigator.platform),
    () => searchShortcutLabel(""),
  );
}

/** The box's text, reporting each switch between empty and a query. */
function useSearchQuery(onSearchingChange: (searching: boolean) => void): {
  query: string;
  searching: boolean;
  changeQuery: (next: string) => void;
} {
  const [query, setQuery] = useState("");
  const searching = isQuery(query);
  const changeQuery = (next: string) => {
    if (isQuery(next) !== searching) onSearchingChange(!searching);
    setQuery(next);
  };
  return { query, searching, changeQuery };
}

function isQuery(value: string): boolean {
  return value.trim() !== "";
}

/**
 * Escape with a query clears it and stops there, so a drawer listening for
 * Escape stays open; on an empty box it leaves the box and lets the key
 * through.
 */
function escape(
  event: KeyboardEvent<HTMLInputElement>,
  query: string,
  changeQuery: (next: string) => void,
) {
  if (query === "") {
    event.currentTarget.blur();
    return;
  }
  event.stopPropagation();
  changeQuery("");
}

function SearchResults({
  onOpen,
}: {
  onOpen: (result: PageSearchResult) => void;
}) {
  return (
    <Autocomplete.List className="mt-1 empty:hidden">
      {(result: PageSearchResult) => (
        <Autocomplete.Item
          key={result.id}
          value={result}
          render={<Link to={result.id} onClick={() => onOpen(result)} />}
          className="block rounded-sm px-2 py-1.5 text-sm text-muted-foreground data-highlighted:bg-accent data-highlighted:text-accent-foreground"
        >
          {result.title}
        </Autocomplete.Item>
      )}
    </Autocomplete.List>
  );
}

function searchStatusMessage(state: PageIndexState, count: number): string {
  if (state.status === "failed") return "Search is unavailable";
  if (state.status !== "ready") return "Loading…";
  if (count === 0) return "No results";
  return `${count.toLocaleString("en-US")} result${count === 1 ? "" : "s"}`;
}
