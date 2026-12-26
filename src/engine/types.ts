// The wire shapes — the config, page manifest, search documents and
// translations that cross between this node-side pipeline and the browser —
// live in src/contract/, the one module both sides import (ADR-0042).
// Re-exported here so the engine keeps reading the same names.
export type {
  BiacTheme,
  LayoutSwitch,
  PageLayout,
  PageWidth,
  RemoteSource,
  SourceMap,
  SqlTableMap,
} from "../contract/config.js";
export type {
  DiscoveredPageEntry,
  NavDirectory,
  NavPage,
  NavTree,
} from "../contract/manifest.js";
export type {
  PageSearchDocument,
  SearchDocumentSets,
} from "../contract/search.js";
export type {
  TranslationMap,
  TranslationValue,
} from "../contract/translations.js";

import type {
  BiacConfig,
  BiacTheme,
  PageLayout,
  SqlTableMap,
} from "../contract/config.js";
import type { DiscoveredPageEntry } from "../contract/manifest.js";
import type { TranslationMap } from "../contract/translations.js";

/**
 * A page's own chrome switches. Each one the page sets wins over the
 * project's `nav.sidebar`; an absent one falls back to it.
 */
export type PageChrome = Pick<DiscoveredPageEntry, "sidebar" | "header">;

/**
 * A named ` ```sql ` fence lifted out of a page's markdown. The name is the
 * fence's info-string meta — ` ```sql orders ` registers "orders". Execution
 * is deferred; the block is extracted so the manifest can register it.
 */
export interface SqlBlock {
  /**
   * Query name declared in the fence info string, or the `/queries/<path>`
   * reference of a query file a widget's `data` names.
   */
  name: string;
  /** Raw SQL text of the fence body or the query file. */
  sql: string;
  /**
   * True when the only consumer is an aggregate <Histogram>: the registry
   * skips the raw row query and the widget asks DuckDB for SQL bin counts.
   */
  aggregateOnly?: boolean;
}

/**
 * The project's `queries/` directory, read by path under it
 * (`sales/totals.sql`). `read` resolves `undefined` for a file that does
 * not exist or lies outside the directory; `list` names every `.sql` file.
 */
export interface QueryFiles {
  read(name: string): Promise<string | undefined>;
  list(): Promise<string[]>;
}

/**
 * The project's `partials/` directory, read by path under it
 * (`sections/footer.md`). `read` resolves `undefined` for a file that does
 * not exist or lies outside the directory; `list` names every markdown
 * file, which is what a missing reference is matched against.
 */
export interface PartialFiles {
  read(name: string): Promise<string | undefined>;
  list(): Promise<string[]>;
}

/**
 * The project's `components/` directory, read by path under it
 * (`KpiCard.md`). `read` resolves `undefined` for a file that does not exist
 * or lies outside the directory; `list` names every markdown file, which is
 * what a component's tag name and its errors are derived from.
 */
export interface ComponentFiles {
  read(name: string): Promise<string | undefined>;
  list(): Promise<string[]>;
}

/**
 * The project's include sources, read in one compile-time stage: `partials/`
 * for `<Partial file="…" />` and `components/` for a component tag. Each is
 * read by path under its own directory.
 */
export interface Includes {
  readonly partials: PartialFiles;
  readonly components: ComponentFiles;
}

/** Parsed YAML front-matter of a page — arbitrary author keys, title included. */
export interface PageFrontmatter {
  [key: string]: unknown;
}

/** A concrete colour mode — the class `useTheme` puts on `<html>`. */
export type ColourMode = Exclude<BiacTheme, "system">;

/** One `#rrggbb` colour per mode, lower-cased by the loader. */
export type ModeColour = Readonly<Record<ColourMode, string>>;

/** `brand.colors`: each key replaces the theme token of the same name. */
export interface BrandColours {
  /** `--primary` — filled, selected and checked controls. */
  primary?: ModeColour;
  /** `--background` — the page surface and the chart canvas. */
  background?: ModeColour;
  /** `--positive` — a good delta's text and chip. */
  positive?: ModeColour;
  /** `--negative` — a bad delta's text and chip, a red negative value. */
  negative?: ModeColour;
  /** `--field` — the surface of every input, select and toggle row. */
  field?: ModeColour;
  /** `--sidebar` — the navigation sidebar's background. */
  sidebar?: ModeColour;
}

/** A system font stack, named by its generic family — no font file is loaded. */
export type FontStack = "sans-serif" | "serif" | "mono";

/** `brand.fonts`: each key replaces one font token, in both modes. */
export interface BrandFonts {
  /** `--body-font` — running text, controls and chart text. */
  body?: FontStack;
  /** `--heading-font` — markdown headings and the sidebar's site title. */
  heading?: FontStack;
  /** `--code-font` — code fences and inline code. */
  code?: FontStack;
}

/** Per mode, a list of `#rrggbb` colours; a mode left out keeps its default. */
export type ModeColourLists = Partial<Record<ColourMode, readonly string[]>>;

/** A brand colour measured under its contrast floor against a neighbour. */
export interface ContrastShortfall {
  /** Where the failing brand colour is written, e.g. `["brand", "palette", "light", "0"]`. */
  keyPath: readonly string[];
  colour: string;
  /** The neighbour: a theme token name, or the other brand key's written path. */
  against: string;
  againstColour: string;
  ratio: number;
  floor: number;
  /** The WCAG 2.2 success criterion the floor comes from, e.g. `1.4.11`. */
  criterion: string;
  /** Every brand key the author can change to clear the floor. */
  fixes: readonly string[];
}

/** `biac.config.ts`'s optional `brand` block. */
export interface BrandTheme {
  colors: BrandColours;
  /**
   * Per mode, 1–8 series colours laid over `--chart-1`…`--chart-8` by
   * position — the defaults fill the rest, and a mode left out keeps all
   * eight.
   */
  palette: ModeColourLists;
  /**
   * Per mode, the heatmap ramp a widget without its own `colorScale` draws —
   * one colour ramps from the page surface to it, two or more are the ramp
   * as written. A mode left out keeps the default ramp.
   */
  scale: ModeColourLists;
  fonts: BrandFonts;
  /**
   * The root font size in px, 12–24, written as a percentage of the
   * browser's default so a reader's own size still scales it. Every rem —
   * text, spacing, the reading measure, corner radii — scales with it.
   * Left out, the browser's default stands.
   */
  fontSize?: number;
  /**
   * The corner radius `--radius`, `"0"` or a px or rem length up to
   * 24px / 1.5rem, as written; the sm/md/xl corner steps derive from it. A
   * rem radius scales with `fontSize`, a px one does not. Left out, 0.5rem.
   */
  radius?: string;
}

/** `biac.config.ts`'s optional `embed` block: who may frame the site's pages, and who may read its data files. */
export interface EmbedConfig {
  /** Origins (`scheme://host[:port]`) allowed to show the pages in an iframe; empty denies every framer. */
  origins: readonly string[];
  /** Origins allowed to read `/data/` files cross-origin (CORS); empty refuses every other origin. */
  dataOrigins: readonly string[];
}

/**
 * Resolved `biac.config.ts`: every field is concrete after loading — the
 * loader substitutes defaults for anything the project omits. Only the wire
 * subset (`BiacConfig`, src/contract/config.ts) reaches the browser; the
 * fields below that the contract does not carry stay on the node side and
 * each reaches the browser by its own route.
 */
export interface ProjectConfig extends Omit<BiacConfig, "embed"> {
  /** Loader languages: the defaults with the project's `interpreters` merged over them. Engine-only — never sent to the browser. */
  interpreters: DataLoaderInterpreters;
  /** Sidebar folder titles. Engine-only — they reach the browser inside the manifest's `navTree`. */
  directories: DirectoryTitles;
  /** Brand colours, palette, heatmap scale and fonts; colours and palette contrast-checked. Engine-only — they reach the browser as a `<style>` in index.html. */
  brand: BrandTheme;
  /** Framing allowlist: the dev and preview servers send it as response headers, and a framed page posts its height only to a listed parent. */
  embed: EmbedConfig;
  /** Absolute path the built site deploys under, "/"-wrapped ("/bi-as-code/"); vite emits asset URLs beneath it. */
  base: string;
}

/**
 * `biac.config.ts` `directories`: a first-level folder of `pages/`, keyed
 * `"pages/<folder>"`, → the title its sidebar group and breadcrumb show.
 * The URL keeps the folder name.
 */
export type DirectoryTitles = Record<string, { title: string }>;

/**
 * A widget tag marked `export="name"` — the declaration of one exported
 * widget module. The sweep strips the attribute, so the compiled page never
 * passes it to the widget's props.
 */
export interface ExportedWidgetTag {
  /** The module's file name under `build/widgets/`, as the attribute wrote it. */
  name: string;
  /** The widget tag's name — one the web's mount entry renders. */
  widget: string;
  /**
   * The tag's literal string attributes, `export` stripped. `data` is
   * always present: the sweep fails an export whose `data` names no sql
   * block on the page.
   */
  props: Record<string, string> & { readonly data: string };
}

/**
 * The compiled form of one page: `code` is an ESM module whose default export
 * is the MDX component and whose `frontmatter`/`title`/`sqlBlocks`/`sqlTables`
 * named exports mirror the returned fields. `title` is the front-matter title, the
 * first non-empty h1 otherwise, and null when the page is untitled.
 */
export interface CompiledPage {
  /** ESM module source for the page. */
  code: string;
  frontmatter: PageFrontmatter;
  title: string | null;
  sqlBlocks: SqlBlock[];
  /** Validated `sql:` front-matter — table name → `data/` file path. */
  sqlTables: SqlTableMap;
  /** Project ∪ page tables the page's blocks actually name; empty for prose pages. */
  resolvedSqlTables: SqlTableMap;
  /** Widget tags marked `export="name"`, the attribute stripped from the tag. */
  exportedWidgets: ExportedWidgetTag[];
  /**
   * Every file the page inlined, as project-root paths in page order, each
   * once (`partials/note.md`).
   */
  includedFiles: string[];
  /** Validated layout front-matter — `page_width` and `cards` when the page sets them. */
  layout: PageLayout;
  /** The page's front-matter `brand:` as a stylesheet of only the keys it sets; empty when it sets none. */
  brandCss: string;
  /** True when the page names `$translations`, so it imports `virtual:biac-translations`. */
  readsTranslations: boolean;
}

/**
 * Why a page failed to compile, in the shape the SPA renders in place of the
 * page. `line`/`column` are 1-based positions in the page file and exist only
 * when the failure points at one (an MDX syntax error does; a front-matter
 * rule does not).
 */
export interface PageCompileError {
  /** Page file relative to the project root, e.g. "pages/nested/page.md". */
  file: string;
  message: string;
  line?: number;
  column?: number;
}

/**
 * Data loader interpreters: a loader's last extension (`.py`) → the argv
 * it runs with, the loader's path appended. An empty argv runs the loader
 * file itself.
 */
export type DataLoaderInterpreters = Readonly<
  Record<string, readonly string[]>
>;

/**
 * `translations.yaml` as authored: ISO 639-1 language code → its
 * translations, in file order. Every value is already a string.
 */
export type TranslationsFile = Record<string, TranslationMap>;

/**
 * Every declared language with its keys resolved: the `en` translations
 * merged under the language's own, `$t()` references expanded.
 */
export interface ResolvedTranslations {
  /** Declared languages in file order; the first is the default. */
  languages: string[];
  byLanguage: Record<string, TranslationMap>;
}

/** Whether a page's MDX names `$translations`, found while it compiles. */
export interface PageTranslationUse {
  reads: boolean;
}

/** A page's site-search front-matter after the tolerant read. */
export interface PageSearchFields {
  /** False when the page sets `index: false`. */
  indexed: boolean;
  /** `keywords` joined with ", "; "" when absent. */
  keywords: string;
}
