# ADR-0047 — A failed route chunk reloads once before showing the error face

Status: accepted
Date: 2026-12-18
Amends: [ADR-0031](0031-sso-is-a-proxy-in-front-of-a-private-bucket.md)

## Context

Every page is a lazy dynamic import emitted by `virtual:biac-pages` (`src/engine/manifest-module.ts`) and resolved by a route loader (`src/web/src/features/pages/page-router.tsx`). ADR-0031 documented what happens behind a proxy when both the proxy session and the identity provider's session expire: filters on already-loaded data keep working, but an in-app navigation to an unvisited page makes the chunk request land on the sign-in HTML and throw, so the reader sees the "This page failed to render" error face from `PageError` (`src/web/src/features/pages/page-error.tsx`). A reload signs in and returns to the page, so the error face is a dead end one browser reload away from recovery.

An automatic reload solves that path, but only if a persistent failure — a chunk that is genuinely missing or a still-expired session — cannot make the browser reload forever.

## Decision drivers

- Recover the expired-proxy navigation with one reload, without asking the reader to understand the error face.
- Never reload on an ordinary page render or loader failure; a wrong reload would hide bugs and loop.
- Never loop when the route chunk remains unavailable.
- Works in `biac dev` and built sites, where Vite's native ESM dynamic imports throw browser-specific messages rather than a Webpack `ChunkLoadError`.
- Keep the recovery at the route boundary that owns the lazy import, not in every widget or lazy feature.

## Options considered

| Option                                                        | Pro                                                                                        | Con                                                                                                          |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| Leave the status quo, show `PageError` immediately            | No code                                                                                    | The expired-proxy navigation stays a dead end until the reader reloads manually                              |
| Reload on every route loader rejection                        | Simple catch                                                                               | Loops on persistent chunk failures and hides real loader bugs                                                |
| Show a manual reload instruction like Streamlit's chunk error | No automatic reload risk                                                                   | Puts the recovery work on the reader; still leaves the error face as the first result                        |
| Listen globally to Vite's `vite:preloadError` and reload      | Covers every dynamic chunk                                                                 | Also catches unrelated lazy chunks and does not cover native ESM import rejections outside that preload path |
| Catch chunk rejections in the route loader and reload once    | Covers dev and built route chunks, ignores non-chunk errors, scopes the guard to the route | Widgets/search/editor lazy chunks need their own recovery if that is ever wanted                             |

## Decision

- `src/web/src/features/pages/route-chunk-recovery.ts` owns the chunk-load classifier and the once-only guard. A failure counts only when it is a `ChunkLoadError` by name or its message matches a known browser/Vite dynamic-import failure (`failed to fetch dynamically imported module`, `error loading dynamically imported module`, `importing a module script failed`, `unable to preload css for`, `failed to load module script`, `loading chunk … failed`).
- The guard stores the failed route (`entry.route`) in `sessionStorage` through the guarded storage seam (`src/web/src/lib/safe-storage.ts`). Before reloading, the write is read back: if storage refused the marker, no reload happens and the existing error face shows, so a browser without storage cannot loop.
- `buildPageRouter`'s `pageRoute` loader catches the rejected `entry.load()`. On a first chunk failure for that route it writes the marker, calls the injected reload function (defaulting to `window.location.reload`), and keeps the loader pending so the error face does not flash while the reload starts. On a second failure for the same route, or any non-chunk error, it throws to the existing `PageError` boundary.
- A successful route load clears the marker, so after the app has loaded a route again a later transient chunk failure on any route reloads once again.
- `PageError` and its copy stay unchanged; the scene's `ErrorBoundary`/`ErrorElement` split (Streamlit showing a separate manual chunk message) is not ported.

## Consequences

- ADR-0031's expired-session consequence changes: an in-app navigation to an unvisited page now reloads once, letting the proxy sign-in renew the session and return to the page; a persistent chunk failure still shows "This page failed to render" after the one reload, with no loop.
- `docs/pages/ship/sso-behind-a-proxy.md` and ADR-0031 must describe the new behavior; they are updated with the slice.
- Recovery is bounded to route chunks; lazy chunks loaded inside a mounted page (the `?edit` editor, site search index, widget lazy modules) keep their current behavior. A global preload handler is deliberately not added.
- The guard depends on `sessionStorage` surviving a reload in the same tab; when it is unavailable or refuses writes, biac prefers showing the error face over risking an unbounded reload loop.
