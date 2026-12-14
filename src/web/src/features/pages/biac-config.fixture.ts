import type { BiacConfig } from "virtual:biac-config";

/**
 * A complete project config for a story or a test that renders the shell,
 * so a new wire field is one edit here instead of one per fixture. Pass only
 * what the case is about.
 *
 * @example
 * biacConfigFixture({ title: "biac", theme: "light" });
 */
export function biacConfigFixture(
  overrides: Partial<BiacConfig> = {},
): BiacConfig {
  return {
    title: "ACME Site",
    theme: "system",
    nav: { sidebar: true },
    sqlTables: {},
    sources: {},
    layout: {
      page_width: "article",
      cards: false,
      table_of_contents: true,
      table_of_contents_label: "On this page",
    },
    embed: { origins: [] },
    ...overrides,
  };
}
