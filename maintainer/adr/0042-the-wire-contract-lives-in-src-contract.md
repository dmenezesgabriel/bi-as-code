# ADR-0042 — The engine and the SPA share one wire contract in `src/contract/`

Status: accepted
Date: 2026-12-08

## Context

The engine serves the SPA through a handful of Vite virtual modules — `virtual:biac-config`, `virtual:biac-pages`, `virtual:biac-languages`, `virtual:biac-search`, `virtual:biac-translations`. A virtual id has no file on disk, so TypeScript's only way to type those imports was a set of ambient declarations in `src/web/src/virtual-*.d.ts`, each hand-copying the shapes the engine serialises out of `src/engine/types.ts`. The copies drifted quietly: a field added to the engine's `BiacConfig` left the SPA compiling against a stale row, and the browser-side config declared a second `BiacConfig` with a different field set.

`.dependency-cruiser.cjs` already forbids `src/engine` from importing `src/web` and `src/web` from importing `src/engine` — the direction is deliberate, because the engine is node-side and the SPA is browser-side. That rule leaves no shared file between the two, which is why the shapes were copied rather than imported. The `{{$translations.key}}` lookup had the same shape twice for the same reason: once in `src/engine/page-search-text.ts` for site-search prose, once in `src/web/src/features/pages/interpolate.ts` for SQL interpolation.

## Decision drivers

- One definition per fact that crosses the boundary: a field added or renamed is one edit, and the emitter fails to compile until it serves the new field.
- Neither side may acquire the other's dependencies — no node builtins in the browser bundle, no DOM or React types in the engine.
- The boundary must stay visible: a reader can find every wire shape in one place instead of diffing two declarations.

## Options considered

| Option                                                        | Pro                                                                      | Con                                                                                                      |
| ------------------------------------------------------------- | ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| Keep the ambient declarations, add a type-equivalence test    | No new layer; the test catches drift                                     | Two declarations still exist; the test proves they match today, not that an author edited the right one  |
| Generate the `.d.ts` from `src/engine/types.ts` at build time | One source by construction                                               | Generated types are absent from a fresh checkout and from Storybook until something runs; harder to read |
| A shared `src/contract/` both sides import                    | One definition; ordinary imports; no build step; the boundary is visible | A fourth top-level layer, a `paths` alias on each side, and an emitted `dist/contract/` the CLI ships    |

## Decision

`src/contract/` holds the shapes that cross between the engine and the browser, and every wire type is imported from there by both sides.

- `config.ts` — the browser's `BiacConfig`, its `nav` block, `PageLayout`/`PageWidth`/`LayoutSwitch`, `SqlTableMap`, `BiacTheme`.
- `manifest.ts` — `ManifestPageEntry` (the serialised row), `DiscoveredPageEntry` (row plus the nav-only `icon`), and the `NavPage`/`NavDirectory`/`NavTree` tree.
- `search.ts` — `PageSearchDocument` and `SearchDocumentSets`.
- `translations.ts` — `TranslationMap`/`TranslationValue` and the one `translationText(translations, key)`.
- `languages.ts` — deliberately absent: that wire is two functions over `string[]`, so a contract module would restate the declaration rather than share a shape.

The contract imports nothing outside itself, enforced by the `contract-imports-nothing` rule in `.dependency-cruiser.cjs`. The one runtime export is `translationText`, which both sides call; everything else is a type and erases at build.

The engine's fully resolved `biac.config.ts` is `ProjectConfig` in `src/engine/types.ts`, extending `Omit<BiacConfig, "embed">` with the engine-only fields (`interpreters`, `directories`, `brand`, `embed`, `base`). `configModuleSource` builds its output literal as the contract's `BiacConfig`, so a field added to the wire shape is a compile error until it is served — and a field the browser never needs is not in the wire type at all.

The virtual modules declare their runtime surface in `src/web/src/virtual-*.d.ts` and type it from the contract. The names stay per module rather than one `export *`: `pages[].load` resolves a page module, which carries React's `ComponentType`, a shape only the browser can name.

## Consequences

- Adding a wire field is one edit in `src/contract/` plus the emitter's literal; the SPA sees it through the declaration. Removing one fails the emitter the same way.
- `src/contract/` compiles into `dist/contract/` (the CLI's imports use the NodeNext `.js` convention) and ships in the npm tarball alongside `dist/engine/` and `src/web/`.
- The SPA resolves the contract through a `@contract/*` `paths` alias in both tsconfigs plus Vite, Vitest and Storybook aliases, because an ambient module declaration cannot re-export through a relative name (TS2439).
- The `translationText` rule has one home: a missing key is `undefined`, and each caller decides what absence means — the engine's search prose treats it as empty text, the browser's interpolation as a located error.
- A future reader may be tempted to merge the engine's `ProjectConfig` and the wire `BiacConfig` back into one type. The split is what hides `interpreters`, `brand`, `directories` and `base` from the browser bundle; merging them re-leaks engine internals across the boundary.
