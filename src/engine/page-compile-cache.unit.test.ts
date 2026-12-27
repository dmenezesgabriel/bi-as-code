import { describe, expect, it } from "vitest";
import { NO_BRAND } from "./brand-config.js";
import { createPageCompileCache } from "./page-compile-cache.js";
import type {
  ComponentFiles,
  Includes,
  PartialFiles,
  ProjectConfig,
  QueryFiles,
  ResolvedTranslations,
} from "./types.js";

const baseLayout: ProjectConfig["layout"] = {
  page_width: "article",
  cards: false,
  table_of_contents: true,
  table_of_contents_label: "On this page",
};

const baseConfig: ProjectConfig = {
  title: "Test",
  theme: "system",
  nav: { sidebar: true },
  sqlTables: {},
  sources: {},
  layout: baseLayout,
  embed: { origins: [], dataOrigins: [] },
  base: "/",
  interpreters: {},
  directories: {},
  brand: NO_BRAND,
};

const EN_TRANSLATIONS: ResolvedTranslations = {
  languages: ["en"],
  byLanguage: { en: { title: "Hello" } },
};

function fileSource(files: Record<string, string>): {
  read(name: string): Promise<string | undefined>;
  list(): Promise<string[]>;
} {
  return {
    read: async (name) => files[name],
    list: async () => Object.keys(files).sort(),
  };
}

function includesOf(
  partials: Record<string, string> = {},
  components: Record<string, string> = {},
): Includes {
  const toFiles = (files: Record<string, string>) => fileSource(files);
  return {
    partials: toFiles(partials) as PartialFiles,
    components: toFiles(components) as ComponentFiles,
  };
}

function sourcesOf(overrides: {
  markdown?: string;
  config?: ProjectConfig;
  queryFiles?: QueryFiles;
  includes?: Includes;
  loadTranslations?: () => Promise<ResolvedTranslations>;
}) {
  return {
    markdown: overrides.markdown ?? "# Hi\n",
    file: "pages/a.md",
    config: overrides.config ?? baseConfig,
    queryFiles: overrides.queryFiles ?? (fileSource({}) as QueryFiles),
    includes: overrides.includes ?? includesOf(),
    loadTranslations:
      overrides.loadTranslations ?? (async () => EN_TRANSLATIONS),
  };
}

describe("page compile cache", () => {
  it("returns the same compiled page while source, config and files are unchanged", async () => {
    // Arrange
    const cache = createPageCompileCache();
    const sources = sourcesOf({});

    // Act
    const first = await cache.compile(sources);
    const second = await cache.compile(sourcesOf({}));

    // Assert
    expect(second).toBe(first);
  });

  it("recompiles when the page markdown changes", async () => {
    // Arrange
    const cache = createPageCompileCache();
    const first = await cache.compile(sourcesOf({ markdown: "# One\n" }));

    // Act
    const second = await cache.compile(sourcesOf({ markdown: "# Two\n" }));

    // Assert
    expect(second).not.toBe(first);
    expect(second.title).toBe("Two");
  });

  it("recompiles when the config object is replaced", async () => {
    // Arrange
    const cache = createPageCompileCache();
    const first = await cache.compile(sourcesOf({}));

    // Act
    const second = await cache.compile(
      sourcesOf({ config: { ...baseConfig, title: "Other" } }),
    );

    // Assert
    expect(second).not.toBe(first);
  });

  it("recompiles a page when a query file it read changes", async () => {
    // Arrange
    const cache = createPageCompileCache();
    let sql = "select 1";
    const queryFiles = (): QueryFiles => ({
      read: async () => sql,
      list: async () => ["q.sql"],
    });
    const markdown = '# Hi\n\n<Table data="/queries/q" />\n';
    const first = await cache.compile(
      sourcesOf({ markdown, queryFiles: queryFiles() }),
    );
    sql = "select 2";

    // Act
    const second = await cache.compile(
      sourcesOf({ markdown, queryFiles: queryFiles() }),
    );

    // Assert
    expect(second).not.toBe(first);
    expect(second.sqlBlocks).toEqual([{ name: "/queries/q", sql: "select 2" }]);
  });

  it("keeps the cached page when an unread query file changes", async () => {
    // Arrange
    const cache = createPageCompileCache();
    const queries = { "q.sql": "select 1", "other.sql": "select 9" };
    const first = await cache.compile(
      sourcesOf({
        markdown: '# Hi\n\n<Table data="/queries/q" />\n',
        queryFiles: fileSource(queries) as QueryFiles,
      }),
    );
    queries["other.sql"] = "select 10";

    // Act
    const second = await cache.compile(
      sourcesOf({
        markdown: '# Hi\n\n<Table data="/queries/q" />\n',
        queryFiles: fileSource(queries) as QueryFiles,
      }),
    );

    // Assert
    expect(second).toBe(first);
  });

  it("recompiles a page when an included partial changes", async () => {
    // Arrange
    const cache = createPageCompileCache();
    const partials = { "p.md": "first body" };
    const markdown = '# Hi\n\n<Partial file="/partials/p.md" />\n';
    const first = await cache.compile(
      sourcesOf({ markdown, includes: includesOf(partials) }),
    );
    partials["p.md"] = "second body";

    // Act
    const second = await cache.compile(
      sourcesOf({ markdown, includes: includesOf(partials) }),
    );

    // Assert
    expect(second).not.toBe(first);
    expect(second.code).toContain("second body");
  });

  it("recompiles a page that reads translations when they are replaced", async () => {
    // Arrange
    const cache = createPageCompileCache();
    const markdown = "# {$translations.title}\n";
    const first = await cache.compile(
      sourcesOf({ markdown, loadTranslations: async () => EN_TRANSLATIONS }),
    );
    const updated: ResolvedTranslations = {
      languages: ["en"],
      byLanguage: { en: { title: "Updated" } },
    };

    // Act
    const second = await cache.compile(
      sourcesOf({ markdown, loadTranslations: async () => updated }),
    );

    // Assert
    expect(second).not.toBe(first);
    expect(second.readsTranslations).toBe(true);
  });
});
