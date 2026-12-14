import type {
  BiacConfig,
  RemoteSource,
  SourceMap,
} from "../contract/config.js";
import { postgresSnapshotUrl } from "./postgres-snapshot-url.js";
import type {
  DeclaredSource,
  DeclaredSourceMap,
  ProjectConfig,
} from "./types.js";

/** The module the SPA reads the project's browser-safe config from. */
export const VIRTUAL_CONFIG_ID = "virtual:biac-config";

/**
 * The browser's `virtual:biac-config`. Interpreters stay behind: they
 * hold host paths (`process.execPath`) and the module ships in the build.
 * The literal is typed as the wire shape, so a field added to
 * `BiacConfig` is a compile error here until it is served.
 *
 * @example
 * configModuleSource(await loadBiacConfig(root));
 * // → 'export const config = {"title":"biac","theme":"system",…};\n'
 */
export function configModuleSource(config: ProjectConfig): string {
  // `directories` reaches the browser already applied, in the manifest's
  // `navTree`; `brand` as the index.html style `brandStyleTags` injects.
  // `embed.origins` ships as well: the `frame-ancestors` header already
  // publishes them, and a framed page needs them to address its parent.
  // `embed.dataOrigins` stays behind: no browser code reads it, and each
  // origin is told only its own match (ADR-0025), not the whole list.
  // `base` stays behind: vite bakes it as `import.meta.env.BASE_URL` at
  // build, which is the value the SPA reads.
  // A browser source URL ships, and a built report therefore publishes it to
  // whoever loads it (ADR-0045) — the alternative is no static build. A
  // PostgreSQL connection URL never ships; the browser gets only its
  // snapshot path (ADR-0046).
  const browserConfig: BiacConfig = {
    title: config.title,
    theme: config.theme,
    nav: config.nav,
    sqlTables: config.sqlTables,
    sources: browserSources(config.sources),
    layout: config.layout,
    embed: { origins: config.embed.origins },
  };
  return `export const config = ${JSON.stringify(browserConfig)};\n`;
}

/** Project declared sources into the browser's attachable map. */
function browserSources(sources: DeclaredSourceMap): SourceMap {
  const browser: Record<string, RemoteSource> = Object.create(null);
  for (const [name, source] of Object.entries(sources)) {
    browser[name] = browserSource(name, source);
  }
  return browser;
}

function browserSource(name: string, source: DeclaredSource): RemoteSource {
  if ("postgres" in source) return { url: postgresSnapshotUrl(name) };
  return { url: source.url };
}
