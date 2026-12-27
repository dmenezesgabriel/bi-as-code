import type {
  ExportedWidgetTag,
  PageLayout,
  SqlBlock,
  SqlTableMap,
} from "./types.js";

/**
 * Pass counters for one build's page pipeline. Tests read them to prove each
 * page is compiled once, its references parsed once, discovery and component
 * sources memoized, and the extension tree verified once per build.
 */
export interface PagePipelineCounts {
  pageCompiles: number;
  referencePasses: number;
  pageDiscoveries: number;
  componentSourcePasses: number;
  extensionVerifications: number;
}

/** The metadata an exported widget module is baked from, recorded at compile. */
export interface CompiledWidgetPage {
  readonly file: string;
  readonly exportedWidgets: readonly ExportedWidgetTag[];
  readonly sqlBlocks: readonly SqlBlock[];
  readonly sqlTables: SqlTableMap;
  readonly layout: PageLayout;
}

/** Build-scoped counters plus the compiled widget metadata the SPA transform saw. */
export interface PagePipelineJournal {
  readonly counts: PagePipelineCounts;
  readonly compiledPages: ReadonlyMap<string, CompiledWidgetPage>;
  recordCompiledPage(
    file: string,
    page: Omit<CompiledWidgetPage, "file">,
  ): void;
}

/**
 * A fresh zeroed counter block, one per build.
 *
 * @example
 * const counts = createPagePipelineCounts();
 * await build([root], { counts });
 * counts.pageCompiles; // pages in the project
 */
export function createPagePipelineCounts(): PagePipelineCounts {
  return {
    pageCompiles: 0,
    referencePasses: 0,
    pageDiscoveries: 0,
    componentSourcePasses: 0,
    extensionVerifications: 0,
  };
}

/**
 * One build's pipeline journal, sharing the caller's counter block when given.
 *
 * @example
 * const journal = createPagePipelineJournal();
 * journal.recordCompiledPage("pages/a.md", page);
 */
export function createPagePipelineJournal(
  counts: PagePipelineCounts = createPagePipelineCounts(),
): PagePipelineJournal {
  const compiledPages = new Map<string, CompiledWidgetPage>();
  return {
    counts,
    compiledPages,
    recordCompiledPage(file, page) {
      compiledPages.set(file, {
        file,
        exportedWidgets: page.exportedWidgets,
        sqlBlocks: page.sqlBlocks,
        sqlTables: page.sqlTables,
        layout: page.layout,
      });
    },
  };
}
