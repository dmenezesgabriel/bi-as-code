import type { SqlTableMap } from "./config.js";

/**
 * One page row as `virtual:biac-pages` serialises it. `load` is not here:
 * it resolves a page module, a shape only the browser can name
 * (`src/web/src/features/pages/types.ts`).
 */
export interface ManifestPageEntry {
  /** URL path the page serves — "/" for pages/index.md, "/nested" for pages/nested/index.md. */
  route: string;
  /** Page file as a posix path relative to the project root, e.g. "pages/nested/page.md". */
  file: string;
  /** True when the route came from the index convention (file named index.md or index.mdx). */
  isIndex: boolean;
  /** Front-matter `title`; absent when the page declares none. */
  title?: string;
  /** Front-matter `sidebar_position`; absent when omitted or not a number. */
  sidebarPosition?: number;
  /** Front-matter `sidebar`; absent when omitted or not a boolean. */
  sidebar?: boolean;
  /** Front-matter `header`; absent when omitted or not a boolean. */
  header?: boolean;
  /**
   * The project/page tables the page's own blocks name — table name →
   * `data/` path, absent on a prose page. A route loader starts DuckDB for
   * exactly these before the page module loads.
   */
  sqlTables?: SqlTableMap;
  /**
   * True when the built page module embeds build-time results for every
   * block, so its route loader leaves DuckDB to boot on first use instead of
   * warming it up front.
   */
  querySnapshots?: boolean;
}

/**
 * A discovered page: the manifest row plus front-matter the manifest
 * consumes instead of serialising — `icon` reaches the browser inside
 * `navTree`, never on the row.
 */
export interface DiscoveredPageEntry extends ManifestPageEntry {
  /** Front-matter `icon`; absent when omitted or outside the catalog. */
  icon?: string;
}

/** One page link inside the sidebar nav tree. */
export interface NavPage {
  /** Display label: front-matter title, "Home", or the deslugified file name. */
  name: string;
  /** Route the link navigates to. */
  href: string;
  /** Catalog icon name shown before the label; absent when the page names none. */
  icon?: string;
}

/** A collapsible sidebar group holding every page under one first path segment. */
export interface NavDirectory {
  /** The first path segment, e.g. "nested" for pages/nested/*. */
  id: string;
  /** The folder's `directories` title in `biac.config.ts`, else the deslugified segment, e.g. "Nested" / "User Guides". */
  name: string;
  pages: NavPage[];
}

/**
 * The two-level sidebar tree derived from the page manifest: root pages plus
 * one directory per first path segment. Rendered by the SPA's sidebar nav.
 */
export interface NavTree {
  rootPages: NavPage[];
  directories: NavDirectory[];
}
