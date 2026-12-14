/**
 * The browser's view of `biac.config.ts`, served by `virtual:biac-config`.
 * This is the wire shape: every field here is serialised into the module the
 * SPA reads, and nothing else crosses — interpreters, directory titles, brand
 * values and the base path stay behind, each reaching the browser by its own
 * route (`src/engine/config-module.ts`).
 */
export interface BiacConfig {
  /** Site name: sidebar header and the document-title fallback. */
  title: string;
  /** Project theme default; a persisted user toggle overrides it. */
  theme: BiacTheme;
  nav: NavConfig;
  /** Project-wide `sql:` tables — name → `data/` path; merged with each page's own `sqlTables`. */
  sqlTables: SqlTableMap;
  /** Project-wide remote database sources, keyed by the catalog name a query reads. */
  sources: SourceMap;
  /** Project-wide page layout; a page's own layout front-matter overrides it key by key. */
  layout: Required<PageLayout>;
  embed: {
    /** Origins allowed to frame the site; a framed page posts its height only to one of them. */
    origins: readonly string[];
  };
}

/**
 * One remote database a project declares — the browser attaches it read-only
 * and queries it by the name it is keyed under. An entry is an object rather
 * than a bare URL so a second source kind is a new field, not a new shape
 * ([ADR-0045](../../maintainer/adr/0045-a-remote-source-is-attached-read-only-in-the-browser.md)).
 */
export interface RemoteSource {
  /**
   * One of two things, both resolved under the deployment's base before the
   * attach:
   *
   * - an absolute `http(s)` URL, usually read from `process.env` in
   *   `biac.config.ts`. It may carry a signed URL's query string; user info is
   *   refused at load, because that is a password in a tracked file. In a
   *   built report this value reaches the browser, so a viewer can read it.
   * - a project-relative `data/…duckdb` file, which the site itself serves —
   *   the same files a `sql:` table reads, so it works in `biac dev`, in
   *   `biac build` and in `biac preview` alike.
   * - an engine-generated `__biac/sources/…duckdb` snapshot path, relative to
   *   the base, substituted by `configModuleSource` for a declared PostgreSQL
   *   source (ADR-0046).
   */
  url: string;
}

/** Every declared source: catalog name → the source it attaches. */
export type SourceMap = Readonly<Record<string, RemoteSource>>;

/** Chrome/navigation settings: the project's `nav` block. */
export interface NavConfig {
  /** False removes the sidebar entirely — content spans the viewport. */
  sidebar: boolean;
}

/**
 * The project-level theme default: a fixed mode or `"system"` to follow
 * `prefers-color-scheme` until the user toggles.
 */
export type BiacTheme = "light" | "dark" | "system";

/**
 * How wide a page's content runs: `article` keeps the reading column,
 * `full` fills the space beside the sidebar.
 */
export type PageWidth = "article" | "full";

/**
 * A page's validated layout front-matter. A key the author left out stays
 * absent, so a project-wide default can still fill it.
 */
export interface PageLayout {
  page_width?: PageWidth;
  /** True puts each chart, table and big value on its own card. */
  cards?: boolean;
  /** False hides the right-rail table of contents. */
  table_of_contents?: boolean;
  /** The table of contents' heading and the name of its `nav` landmark. */
  table_of_contents_label?: string;
}

/** The `PageLayout` keys that are strict on/off booleans. */
export type LayoutSwitch = "cards" | "table_of_contents";

/**
 * A page's `sql:` front-matter after validation: table name → `data/` path
 * relative to the project root. The client registers each entry as a duckdb
 * table when the page mounts.
 */
export type SqlTableMap = Record<string, string>;
