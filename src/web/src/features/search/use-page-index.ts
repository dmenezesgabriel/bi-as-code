import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type {
  LoadPageSearchDocuments,
  PageIndex,
  PageIndexState,
  PageSearchDocument,
  PageSearchResult,
  PageSearchSource,
} from "./types";

/** A loaded search: its document source and the builder the render path shares. */
type ReadySearch = {
  readonly status: "ready";
  readonly source: PageSearchSource;
  readonly build: (documents: readonly PageSearchDocument[]) => PageIndex;
};

/** The documents and the index builder, once both have loaded. */
type LoadedSearch =
  { readonly status: "idle" | "loading" | "failed" } | ReadySearch;

/**
 * The site-search index over `language`'s documents, built the first time
 * `prepare` is called — on the box's first focus — so a reader who never
 * searches never downloads the documents or the search library: both are
 * dynamic imports, their own chunks in a build. Later calls are no-ops.
 * The index rebuilds when the language changes or the documents update.
 *
 * `find` answers a WebMCP tool call, which can arrive before the box has
 * ever rendered a ready index: it awaits the same load `prepare` starts and
 * queries the index itself. The page render keeps its own memoized index, so
 * at most one extra index exists per documents version.
 *
 * @example
 * const { state, prepare, find } = usePageIndex(loadDocuments, "fr");
 * <input onFocus={prepare} />
 * await find("fulfilment"); // [{ id: "/nested/allocation", title: "Allocation" }]
 */
export function usePageIndex(
  load: LoadPageSearchDocuments,
  language: string | undefined,
): {
  state: PageIndexState;
  prepare: () => void;
  find: (text: string) => Promise<readonly PageSearchResult[]>;
} {
  const { loaded, prepare } = useLoadedSearch(load);
  const source = loaded.status === "ready" ? loaded.source : undefined;
  const documents = useSourceDocuments(source, language);
  const state = useMemo<PageIndexState>(() => {
    if (loaded.status !== "ready") return loaded;
    // Defined once ready: the source is what `documents` was read from.
    return { status: "ready", index: loaded.build(documents ?? []) };
  }, [loaded, documents]);
  const find = useFind(prepare, language);
  return { state, prepare, find };
}

function useLoadedSearch(load: LoadPageSearchDocuments): {
  loaded: LoadedSearch;
  prepare: () => Promise<LoadedSearch>;
} {
  const [loaded, setLoaded] = useState<LoadedSearch>({ status: "idle" });
  const requested = useRef<Promise<LoadedSearch> | undefined>(undefined);
  const prepare = useCallback(() => {
    requested.current ??= loadSearch(load).then(
      (ready) => {
        setLoaded(ready);
        return ready;
      },
      () => {
        const failed = { status: "failed" } as const;
        setLoaded(failed);
        return failed;
      },
    );
    return requested.current;
  }, [load]);
  return { loaded, prepare };
}

/** Loads the documents and the index builder, or rejects. */
function loadSearch(load: LoadPageSearchDocuments): Promise<ReadySearch> {
  return Promise.all([load(), import("./page-index")]).then(
    ([source, { buildPageIndex }]) => ({
      status: "ready",
      source,
      build: buildPageIndex,
    }),
  );
}

/**
 * `text`'s ranked matches over the current language's documents, loading
 * them on the first call. Rejects when the documents failed to load, the
 * same truth the box's status line shows.
 */
function useFind(
  prepare: () => Promise<LoadedSearch>,
  language: string | undefined,
): (text: string) => Promise<readonly PageSearchResult[]> {
  const currentLanguage = useRef(language);
  useEffect(() => {
    currentLanguage.current = language;
  });
  const built = useRef<
    | {
        readonly documents: readonly PageSearchDocument[];
        readonly index: PageIndex;
      }
    | undefined
  >(undefined);
  return useCallback(
    async (text: string) => {
      const loaded = await prepare();
      if (loaded.status !== "ready") {
        throw new Error(
          `Site search is unavailable: the page search documents failed to load, so ${JSON.stringify(text)} could not be searched; expected a ready index`,
        );
      }
      const documents = loaded.source.documentsFor(currentLanguage.current);
      const cache = built.current;
      const index =
        cache?.documents === documents ? cache.index : loaded.build(documents);
      built.current = { documents, index };
      return index.search(text);
    },
    [prepare],
  );
}

const NO_SUBSCRIPTION = () => () => {};

/** `language`'s documents, re-read whenever the source reports an update. */
function useSourceDocuments(
  source: PageSearchSource | undefined,
  language: string | undefined,
): readonly PageSearchDocument[] | undefined {
  return useSyncExternalStore(source?.subscribe ?? NO_SUBSCRIPTION, () =>
    source?.documentsFor(language),
  );
}
