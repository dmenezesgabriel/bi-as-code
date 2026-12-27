import { useMemo, type ComponentType } from "react";
import {
  createRootRoute,
  createRoute,
  createRouter,
  useRouter,
  useRouterState,
  type AnyRoute,
  type AnyRootRoute,
  type RouterHistory,
} from "@tanstack/react-router";
import { AppShell } from "../../App";
import { browserSession } from "../../lib/safe-storage";
import type { DeclaredLanguages } from "../chrome/types";
import { CONSOLE_ROUTE, type ConsolePageProps } from "../console/types";
import { consoleTables } from "../console/console-tables";
import type { Filters } from "../filters/filters";
import type { LoadPageSearchDocuments } from "../search/types";
import type { PageSourcePort } from "../editor/types";
import { CompileErrorPage } from "./compile-error-page";
import { EditablePage } from "./editable-page";
import { MarkdownPage } from "./markdown-page";
import { NotFoundPage } from "./not-found-page";
import { PageBrandStyle } from "./page-brand-style";
import { PageError } from "./page-error";
import { PAGE_URL_TRAILING_SLASH, routeOfPathname } from "./route-of-pathname";
import {
  clearRouteChunkReload,
  recoverRouteChunkOnce,
} from "./route-chunk-recovery";
import type {
  CompiledPageModule,
  DataUpdateSubscription,
  LoadablePageEntry,
  SqlTableMap,
} from "./types";
import type { BiacConfig } from "virtual:biac-config";
import type { NavTree } from "virtual:biac-pages";
import {
  navigationPages,
  type PageNavigationPort,
} from "../webmcp/navigation-webmcp-tools";
import { WebMcpNavigationTools } from "../webmcp/webmcp-navigation-tools";

/**
 * Builds the SPA router from the page manifest: one code-based route per
 * manifest entry whose loader lazily imports the page's module, a shared
 * not-found page for unmatched paths, and an in-page error boundary for
 * modules that fail to load or render. A page the dev server could not
 * compile renders its compile error in the page's place — inside the editor
 * when `?edit` is on. `site` carries `biac.config.ts`
 * into chrome consumers — the title becomes the document-title fallback and
 * `nav.sidebar` gates the sidebar and header, which each page's manifest
 * entry may override; `navTree` feeds the sidebar nav.
 * `pageSource` — passed only by `biac dev` — lets `?edit` open a page in the
 * source editor; `dataUpdates` — likewise dev-only — re-runs a page's
 * queries when a data file it reads changes. `languages` — the ones
 * `translations.yaml` declares — feed the header's language menu, and
 * `loadSearchDocuments` the sidebar's search box. `warmTables` — wired by
 * the app's composition root — starts the DuckDB worker and the route's
 * table registration before the page module loads; a test omits it and the
 * loader simply imports the page. `reloadPage` defaults to a real page
 * reload and is injectable so tests can observe the chunk-recovery reload.
 * `loadConsole` — passed only by `biac dev` — adds the dev-only query
 * console's route beside the pages, with every table the project declares
 * registered before its module resolves; a build passes none and the route
 * does not exist.
 *
 * @example
 * // src/web/src/router.tsx
 * import { pages, navTree } from "virtual:biac-pages";
 * import { config } from "virtual:biac-config";
 * export const router = buildPageRouter(pages, config, navTree);
 */
export function buildPageRouter(
  pages: LoadablePageEntry[],
  site: BiacConfig,
  navTree: NavTree,
  history?: RouterHistory,
  pageSource?: PageSourcePort,
  dataUpdates?: DataUpdateSubscription,
  languages?: DeclaredLanguages,
  loadSearchDocuments?: LoadPageSearchDocuments,
  warmTables?: (tables: SqlTableMap) => void,
  reloadPage?: () => void,
  registerPageFilters?: (filters: Filters) => () => void,
  loadConsole?: () => Promise<ComponentType<ConsolePageProps>>,
) {
  const reload = reloadPage ?? reloadWindow;
  const rootRoute = createRootRoute({
    component: () => (
      <PageRoot
        tree={navTree}
        site={site}
        pages={pages}
        languages={languages}
        loadSearchDocuments={loadSearchDocuments}
        editable={pageSource !== undefined}
        reload={reload}
      />
    ),
    notFoundComponent: NotFoundPage,
  });
  const routeTree = rootRoute.addChildren([
    ...pages.map((entry) =>
      pageRoute(
        rootRoute,
        entry,
        site,
        pageSource,
        dataUpdates,
        warmTables,
        reload,
        registerPageFilters,
      ),
    ),
    ...(loadConsole === undefined
      ? []
      : [
          consoleRoute(
            rootRoute,
            loadConsole,
            consoleTables(site.sqlTables, pages),
            warmTables,
          ),
        ]),
  ]);
  // Filter inputs persist through `history.replaceState`, which the router's
  // history wrapper reports as a REPLACE navigation — and every committed
  // navigation scroll-restores to the top by default, throwing a reader who
  // picked a filter mid-page back to the top. Restoration stays on for real
  // transitions (pathname or hash changed — the hash keeps anchor scrolling)
  // and opts out when only the search string moved.
  let previousLocation: { pathname: string; hash: string } | undefined;
  return createRouter({
    routeTree,
    history,
    // vite bakes the configured `base` as import.meta.env.BASE_URL at
    // build; the router strips it when matching the URL and prepends it to
    // every href it builds, so a prefixed deploy routes and links beneath it.
    basepath: import.meta.env.BASE_URL,
    trailingSlash: PAGE_URL_TRAILING_SLASH,
    defaultErrorComponent: PageError,
    scrollRestoration: ({ location }) => {
      const moved =
        previousLocation === undefined ||
        location.pathname !== previousLocation.pathname ||
        location.hash !== previousLocation.hash;
      previousLocation = { pathname: location.pathname, hash: location.hash };
      return moved;
    },
  });
}

function pageRoute(
  rootRoute: AnyRootRoute,
  entry: LoadablePageEntry,
  site: BiacConfig,
  pageSource: PageSourcePort | undefined,
  dataUpdates: DataUpdateSubscription | undefined,
  warmTables: ((tables: SqlTableMap) => void) | undefined,
  reload: () => void,
  registerPageFilters: ((filters: Filters) => () => void) | undefined,
): AnyRoute {
  const route = createRoute({
    getParentRoute: () => rootRoute,
    path: entry.route,
    loader: async () => {
      // A page with tables starts the wasm boot and its registrations now
      // instead of after React mounts: both overlap the page module's own.
      // A snapshot-complete page answers its first view from the module's
      // embedded rows, so it leaves DuckDB to boot on first interaction.
      if (
        warmTables &&
        entry.querySnapshots !== true &&
        Object.keys(entry.sqlTables ?? {}).length > 0
      ) {
        warmTables(entry.sqlTables ?? {});
      }
      try {
        const mod = await entry.load();
        clearRouteChunkReload(browserSession);
        return mod;
      } catch (error) {
        const recovered = recoverRouteChunkOnce(error, {
          storage: browserSession,
          route: entry.route,
          reload,
        });
        // Keep the loader pending so PageError does not flash before the
        // browser starts the reload.
        if (recovered) return new Promise<never>(() => {});
        throw error;
      }
    },
    component: function PageRoute() {
      const mod = route.useLoaderData();
      return (
        <EditablePage file={entry.file} pageSource={pageSource}>
          {"compileError" in mod ? (
            <CompileErrorPage error={mod.compileError} />
          ) : (
            <CompiledPage
              mod={mod}
              site={site}
              dataUpdates={dataUpdates}
              registerPageFilters={registerPageFilters}
            />
          )}
        </EditablePage>
      );
    },
  });
  return route;
}

/**
 * The dev-only query console's route, outside the page manifest: a route no
 * page serves has no file behind it, so the header offers no Edit link and
 * the sidebar no entry. Its loader registers every table the project's pages
 * declare — the console is opened cold from its own URL, so no page's
 * registration has run — and resolves the console's module, which the
 * composition root passes as a dynamic import gated on `import.meta.hot`, so
 * a build has no route and no console bytes.
 */
function consoleRoute(
  rootRoute: AnyRootRoute,
  loadConsole: () => Promise<ComponentType<ConsolePageProps>>,
  tables: SqlTableMap,
  warmTables: ((tables: SqlTableMap) => void) | undefined,
): AnyRoute {
  const route = createRoute({
    getParentRoute: () => rootRoute,
    path: CONSOLE_ROUTE,
    loader: async () => {
      warmTables?.(tables);
      return loadConsole();
    },
    component: function ConsoleRoute() {
      const Console = route.useLoaderData();
      return <Console tables={Object.keys(tables).sort()} />;
    },
  });
  return route;
}

function reloadWindow(): void {
  window.location.reload();
}

type PageRootProps = {
  tree: NavTree;
  site: BiacConfig;
  pages: LoadablePageEntry[];
  languages: DeclaredLanguages | undefined;
  loadSearchDocuments: LoadPageSearchDocuments | undefined;
  editable: boolean;
  reload: () => void;
};

/**
 * The root route renders the app chrome and mounts the router-level WebMCP
 * navigation tools, so a tab can list and open pages as its sidebar links
 * do. The port is memoized because the effect publishing the tools keys on
 * its identity; a fresh one per navigation would re-register duplicates.
 * The header's Edit link edits a page's source, and only a route the manifest
 * serves has one: the dev console is a route with no file behind it, so
 * `editable` is off there.
 */
function PageRoot({
  tree,
  site,
  pages,
  languages,
  loadSearchDocuments,
  editable,
  reload,
}: PageRootProps) {
  const router = useRouter();
  const onPage = useRouterState({
    select: (state) =>
      pages.some(
        (entry) =>
          entry.route ===
          routeOfPathname((state.resolvedLocation ?? state.location).pathname),
      ),
  });
  const port = useMemo<PageNavigationPort>(
    () => ({
      pages: navigationPages(tree),
      navigate: (route) => router.navigate({ to: route }),
      reload,
      currentRoute: () => routeOfPathname(router.state.location.pathname),
    }),
    [router, tree, reload],
  );
  return (
    <>
      <WebMcpNavigationTools port={port} />
      <AppShell
        tree={tree}
        site={site}
        pages={pages}
        languages={languages}
        loadSearchDocuments={loadSearchDocuments}
        editable={editable && onPage}
      />
    </>
  );
}

type CompiledPageProps = {
  /** The compiled page module the route's loader resolved to. */
  mod: CompiledPageModule;
  site: BiacConfig;
  dataUpdates: DataUpdateSubscription | undefined;
  registerPageFilters: ((filters: Filters) => () => void) | undefined;
};

function CompiledPage({
  mod,
  site,
  dataUpdates,
  registerPageFilters,
}: CompiledPageProps) {
  // The loader resolves to the compiled page module, so named exports
  // (title, sqlBlocks) reach the renderer alongside the MDX component.
  // The compiler emits `resolvedSqlTables`: config ∪ page tables filtered to
  // the ones this page's blocks name (empty for a prose page). A test
  // fixture without it falls back to the full config merge.
  // Memoized: the registry effect keys on this object, and an unstable
  // identity would re-run every query on any re-render.
  const sqlTables = useMemo(
    () => mod.resolvedSqlTables ?? { ...site.sqlTables, ...mod.sqlTables },
    [site.sqlTables, mod.sqlTables, mod.resolvedSqlTables],
  );
  // The config's layout is the project default; each key the page's
  // front-matter sets wins, the rest fall through.
  const layout = { ...site.layout, ...mod.layout };
  // Keyed on the stylesheet so an edited front-matter brand remounts the
  // page, and its charts read their tokens again.
  return (
    <PageBrandStyle key={mod.brandCss} css={mod.brandCss}>
      <MarkdownPage
        page={{ ...mod, sqlTables, layout }}
        siteTitle={site.title}
        dataUpdates={dataUpdates}
        registerPageFilters={registerPageFilters}
      />
    </PageBrandStyle>
  );
}
