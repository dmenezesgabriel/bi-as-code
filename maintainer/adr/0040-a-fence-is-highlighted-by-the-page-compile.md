# ADR-0040 — A fence is highlighted by the page compile, and the browser ships no highlighter

Status: accepted
Date: 2026-12-07

## Context

Every fence was highlighted in the browser: `src/web/src/features/pages/highlighted-pre.tsx` resolved it through shiki after first paint, `src/web/src/features/pages/shiki-highlighter.ts` lazily loaded the grammar and swapped the plain `pre` for shiki's generated one. Two costs followed:

- The page showed plain code first and coloured code a moment later — on every cold load, for every fence.
- Shiki's `bundledLanguages` made each of ~300 grammars a dynamic import, so `build/assets/` carried 325 files and a reader's browser could request any of them. Measured on the example project (2026-12-07): 325 files, of which four are the duckdb engine.

A fence is static content: it does not depend on the reader, the data or the viewport. Highlighting it in the browser repeats a compile on every visit.

## Decision drivers

- The first frame of a fence should be its final frame.
- A language nobody uses on a site should cost that site nothing.
- The highlighter must keep every language authors write, not a fixed "common" subset.
- A page compile already runs a markdown pipeline; one more transform belongs there.

## Options considered

| Option                                                                                              | Pro                                                                     | Con                                                                                                           |
| --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Client highlighter (before)                                                                         | A fence is highlighted immediately when its grammar is cached           | Plain first frame on every cold load; ~300 grammar chunks in the output tree; a runtime the browser downloads |
| Bundle one grammar set in the client (what the field does — highlight.js `common`, or all grammars) | One request, no per-language chunks                                     | A fixed set: every language outside it renders plain, and the used subset pays for the unused one             |
| Highlight at compile time, in the engine                                                            | Nothing for the browser; every language available; first frame is final | Page compile waits on a grammar the first time; a fence's bytes live in the page chunk                        |
| Pre-highlight in the client at build time via a service worker or fetch                             | Keeps the engine out of the client bundle                               | A network dependency per language at runtime — the same flash, later                                          |

## Decision

`src/engine/highlight-fence.ts` highlights a fence during `compilePage` (`rehypeHighlightFences`): it keeps the fence's own `pre` and `code` elements — `code`'s `language-*` class, `meta` name and `echo`/`display` flags are what the SPA reads to run a named query — and replaces only the code's children with shiki's token spans, while the `pre` takes shiki's themed class and background.

The theme stays `createCssVariablesTheme` with the `--shiki-*` variables `src/web/src/styles.css` defines per mode (ADR-0014), so one compile serves light and dark. The JS regex engine runs, not oniguruma, so no wasm asset enters the build. The client keeps `HighlightedPre` for one job: the surface, the horizontal scroller and keyboard focus — the same for a highlighted fence and for one shiki has no grammar for.

Measured on the example project (2026-12-07):

|                             | Before      | After       |
| --------------------------- | ----------- | ----------- |
| files under `build/assets/` | 325         | 17          |
| grammar chunks (of that)    | 321         | 0           |
| `build/assets/index-*.js`   | 1,848,562 B | 1,632,356 B |
| SPA build step              | 6.02 s      | 3.11 s      |
| `biac build` total          | 18.4 s      | 7.7 s       |

## Consequences

- A page's first paint shows the fence in its final colours; there is no highlighter request and no swap.
- A fence's text now lives in its page chunk (token spans instead of one string). A page with many large fences ships more bytes than before, bounded by what that page actually shows.
- The first fence of a language costs a grammar load in whichever process compiles — `biac dev`'s server, `biac build` — not in the reader's browser.
- A fence in a language shiki does not bundle renders exactly as it did: plain code, still scrollable and focusable.
- The engine owns a dependency the client no longer has: `shiki` is imported by `src/engine/`, and `src/web/.storybook/prebundled-deps.ts` no longer pre-bundles it.
