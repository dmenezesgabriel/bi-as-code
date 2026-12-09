import type { CompiledPageModule } from "./types";

/**
 * A page module shaped exactly like the compiled output — `default` is the
 * MDX component receiving `components`, `sqlBlocks` feeds the registry mount
 * decision — with every field at its empty value unless the caller overrides
 * it. Shared by the page's unit tests and its stories so neither restates the
 * compiled shape.
 *
 * @example
 * compiledPage({ sqlBlocks: [{ name: "q", sql: "select 1 as n" }] });
 */
export function compiledPage(
  partial: Partial<CompiledPageModule>,
): CompiledPageModule {
  return {
    default: () => null,
    frontmatter: {},
    title: null,
    sqlBlocks: [],
    sqlTables: {},
    layout: {},
    brandCss: "",
    ...partial,
  };
}
