import type { ComponentType, ElementType } from "react";
import type { PageLayout, SqlTableMap } from "@contract/config";
import type { ManifestPageEntry as ManifestPageRow } from "@contract/manifest";
import type { PageComponentTag } from "@contract/page-tags";
import type { PageQuerySnapshots } from "@contract/query-snapshots";
import type { TranslationMap } from "@contract/translations";
import type { Row } from "../data/types";

export type { PageLayout, SqlTableMap } from "@contract/config";
export type { TranslationMap } from "@contract/translations";

/**
 * One row of `virtual:biac-pages`: the wire fields the engine serialises
 * (`src/contract/manifest.ts`) plus the loader that resolves this page's
 * module — a browser-only shape, so it is added here rather than in the
 * contract.
 */
export type LoadablePageEntry = ManifestPageRow & {
  /** Lazily imports the page's module — invoked on route match. */
  load: () => Promise<PageModule>;
};

/**
 * What the app chrome reads off a manifest entry: on the entry rather than
 * the page module, so the chrome is right before the module loads.
 */
export type PageChromeEntry = Pick<
  LoadablePageEntry,
  "route" | "sidebar" | "header"
>;

/**
 * What a page's module resolves to: the compiled page, or — on the dev
 * server only — the reason it did not compile. A build fails on the first
 * page that does not compile, so a built site never serves the second.
 */
export type PageModule = CompiledPageModule | FailedPageModule;

/** The module the dev server serves for a page that failed to compile. */
export interface FailedPageModule {
  compileError: PageCompileError;
}

/**
 * Why a page failed to compile. `line`/`column` are 1-based positions in
 * the page file and exist only when the failure points at one.
 */
export interface PageCompileError {
  /** Page file relative to the project root, e.g. "pages/nested/page.md". */
  file: string;
  message: string;
  line?: number;
  column?: number;
}

/**
 * One compiled markdown page: `default` is the MDX component (it takes a
 * `components` prop for element overrides); `title` is the resolved page
 * title (front-matter `title`, else the first h1, else null); `sqlBlocks`
 * are the named ```sql fences extracted for the query registry; `sqlTables`
 * is the page's validated `sql:` front-matter (table name → `data/` path);
 * `layout` is its validated layout front-matter.
 */
export interface CompiledPageModule {
  default: ComponentType<MdxPageProps>;
  frontmatter: Record<string, unknown>;
  title: string | null;
  sqlBlocks: SqlBlock[];
  sqlTables: SqlTableMap;
  /** Project ∪ page tables the page's blocks name; absent on hand-built test fixtures. */
  resolvedSqlTables?: SqlTableMap;
  layout: PageLayout;
  /** The page's front-matter `brand:` as a stylesheet; empty when it sets none. */
  brandCss: string;
  /**
   * Present when the page reads `$translations`: the translations of
   * `language`, the first declared language's when it is not one of them.
   */
  translationsFor?: (language: string | undefined) => TranslationMap;
  /**
   * Build-time query results for every block, when the built page module
   * carried them; absent in dev and on pages that stay live.
   */
  initialSnapshots?: PageQuerySnapshots;
}

export interface SqlBlock {
  name: string;
  sql: string;
  /**
   * True when the only consumer is an aggregate <Histogram>: the registry
   * skips the raw row query and the widget asks DuckDB for SQL bin counts.
   */
  aggregateOnly?: boolean;
}

/**
 * Per-named-query state exposed by `QueryRegistryProvider`; a block name
 * present in the map means the page registered a ` ```sql ` fence under it.
 * `message` is display-ready (a `DataError`'s `operation (detail): cause`
 * or an interpolation error naming the offending token).
 */
export type QueryResult =
  | { readonly status: "loading" }
  | { readonly status: "error"; readonly message: string }
  | { readonly status: "success"; readonly rows: Row[] };

/** A changed `data/` file under `biac dev`: its served path and mtime. */
export interface DataUpdate {
  readonly path: string;
  readonly version: number;
}

/** Calls `onUpdate` for every data change until the returned unsubscribe runs. */
export type DataUpdateSubscription = (
  onUpdate: (update: DataUpdate) => void,
) => () => void;

export interface MdxPageProps {
  components?: MdxComponentMap;
  /** The language a page that reads `$translations` renders; the first declared one when absent. */
  language?: string;
}

/**
 * MDX element overrides — built-in page tag → component or intrinsic element.
 * Keyed by `@contract/page-tags`, so a built-in cannot be dropped from the map
 * or misspelled in it without failing the typecheck.
 */
export type MdxComponentMap = Record<PageComponentTag, ElementType>;
