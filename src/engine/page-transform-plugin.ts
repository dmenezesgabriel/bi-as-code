import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Plugin } from "vite";
import { compilePage } from "./compile-page.js";
import {
  componentSources,
  type ComponentSource,
} from "./component-contributions.js";
import { diskComponentFiles } from "./disk-component-files.js";
import { diskPartialFiles } from "./disk-partial-files.js";
import { diskQueryFiles } from "./disk-query-files.js";
import { jsLiteral } from "./js-literal.js";
import { createPageCompileCache } from "./page-compile-cache.js";
import {
  compileErrorModuleSource,
  pageCompileError,
} from "./page-compile-error.js";
import { isPageFile, pageFileOf } from "./project-paths.js";
import type { ProjectContext } from "./project-context.js";
import { queryFilesRead } from "./query-files.js";
import type {
  PageSnapshotPlan,
  QuerySnapshotStore,
} from "./query-snapshots.js";
import type { CompiledPage, Includes } from "./types.js";

/**
 * Compiles every `pages/` module through {@link compilePage}. A page that
 * fails to compile fails `vite build`; the dev server instead serves a module
 * carrying the error, which the SPA renders where the page would be — an
 * author mid-edit keeps the app, and the next good save hot-updates like any
 * other.
 *
 * @example
 * // in pagesPlugin: pageTransformPlugin(context)
 */
export function pageTransformPlugin(
  context: ProjectContext,
  snapshots?: QuerySnapshotStore,
): Plugin {
  const { paths, getConfig, getTranslations, journal } = context;
  const queryFiles = diskQueryFiles(paths.root);
  const componentFiles = diskComponentFiles(paths.root);
  const includes: Includes = {
    partials: diskPartialFiles(paths.root),
    components: componentFiles,
  };
  // One component index per build. The dev server reads components through
  // the compile memo's tracked sources so an edited component is picked up.
  let componentSourcesPromise: Promise<ComponentSource[]> | undefined;
  const loadComponentSources = () => {
    if (componentSourcesPromise === undefined) {
      journal.counts.componentSourcePasses += 1;
      componentSourcesPromise = componentSources(componentFiles);
    }
    return componentSourcesPromise;
  };
  // Dev only: a page re-requested with unchanged content and dependencies is
  // served from the memo; a build compiles each page once.
  const compileCache = createPageCompileCache();
  return {
    name: "biac:pages:transform",
    async transform(code, id) {
      if (!isPageFile(id, paths)) return;
      const file = pageFileOf(id, paths);
      const config = await getConfig();
      const compile = () => {
        if (context.isDevServer()) {
          return compileCache.compile({
            markdown: code,
            file,
            config,
            queryFiles,
            includes,
            loadTranslations: getTranslations,
          });
        }
        journal.counts.pageCompiles += 1;
        return compilePage(
          code,
          file,
          config.sqlTables,
          config.brand,
          queryFiles,
          getTranslations,
          includes,
          loadComponentSources,
        );
      };
      const compiled = context.isDevServer()
        ? await compiledOrErrorModule(compile, file)
        : await compileAndRecord(compile, file, context);
      // The page module inlines each query file's SQL rather than importing
      // it, so vite learns of the file here: an edit to it re-transforms
      // every page that read it and swaps them in place like a page edit.
      for (const queryFile of queryFilesRead(compiled.sqlBlocks)) {
        this.addWatchFile(join(paths.root, queryFile));
      }
      // A fragment is inlined the same way, so an edit re-transforms every
      // page that included it and swaps them in place like a page edit.
      for (const included of compiled.includedFiles) {
        this.addWatchFile(join(paths.root, included));
      }
      // Vite resolves a watched file as an import, so a missing one would
      // fail the page; its creation reloads every page instead.
      if (compiled.readsTranslations && existsSync(paths.translationsFile))
        this.addWatchFile(paths.translationsFile);
      const plan = context.isDevServer() ? undefined : snapshots?.get(file);
      return {
        code: `${compiled.code}${snapshotExport(compiled, plan)}`,
        map: null,
      };
    },
  };
}

/**
 * The page module's embedded snapshot export, only when the plan covers the
 * compiled block set exactly — same names, same SQL, no aggregate-only block
 * whose shaped query the registry never runs. A mismatch drops the export so
 * the page falls back to live DuckDB unchanged.
 */
function snapshotExport(
  compiled: Pick<CompiledPage, "sqlBlocks">,
  plan: PageSnapshotPlan | undefined,
): string {
  if (plan === undefined) return "";
  if (compiled.sqlBlocks.some((block) => block.aggregateOnly === true)) {
    return "";
  }
  if (compiled.sqlBlocks.length !== Object.keys(plan.snapshots).length) {
    return "";
  }
  const matches = compiled.sqlBlocks.every(
    (block) => plan.snapshots[block.name]?.sql === block.sql,
  );
  if (!matches) return "";
  return `\nexport const initialSnapshots = ${jsLiteral(plan.snapshots)};\n`;
}

/** Compiles a page in a build and records its widget metadata for the export sweep. */
async function compileAndRecord(
  compile: () => Promise<CompiledPage>,
  file: string,
  context: ProjectContext,
): Promise<CompiledPage> {
  const compiled = await compile();
  context.journal.recordCompiledPage(file, compiled);
  return compiled;
}

/**
 * The page's compiled module, or — when it does not compile — the module
 * that carries the error to the SPA. Throwing here would make vite answer
 * the module request with a 500 and cover the whole app, the page's own
 * source editor included, with its error overlay.
 */
async function compiledOrErrorModule(
  compile: () => Promise<CompiledPage>,
  file: string,
): Promise<
  Pick<
    CompiledPage,
    "code" | "sqlBlocks" | "readsTranslations" | "includedFiles"
  >
> {
  try {
    return await compile();
  } catch (error) {
    // A page that fails to compile carries no blocks, so it reads no query
    // file. It may have failed on translations.yaml, so it counts as reading
    // that: it watches the file, and fixing the file recovers the page.
    return {
      code: compileErrorModuleSource(pageCompileError(error, file)),
      sqlBlocks: [],
      readsTranslations: true,
      includedFiles: [],
    };
  }
}
