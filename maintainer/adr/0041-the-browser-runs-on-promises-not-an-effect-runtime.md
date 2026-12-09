# ADR-0041 — The browser runs on promises, not on an effect runtime

Status: accepted
Date: 2026-12-07

## Context

Every query, table registration and cancellation in the SPA was expressed as an Effect program: `features/data/` modelled the DuckDB connection as a scoped `Layer`, the page registry unwrapped `Exit` values, and the widget-module mount accepted a `Layer` as its injection point. The library is large — 585 JavaScript modules — and `biac dev` serves them one by one, so a cold `/weekly-review` parsed 13.86 MB of `effect` module graph before the page could paint.

The three things the browser actually used were: a mutex around table registration, a cancellation token for an in-flight query, and three port methods (`registerTable`, `query`, `queryRows`). Effect's layer machinery earned its place on the Node side of the engine, where resources outlive a request and failures travel as values; in the browser each of those has a platform counterpart (`AsyncMutex`, `AbortSignal`, `class extends Error`).

## Decision drivers

- Cold-start bytes the reader waits on: a page that paints faster is the product working.
- The port is consumed by React components; promise-shaped methods need no adapter.
- Cancellation must stay real: re-filter churn aborts in-flight DuckDB reads.
- One runtime per process. Two cancellation models in one tree is a bug source: a consumer that aborts an `AbortController` and expects an `Effect` fiber to notice is wrong in a way no type catches.

## Options considered

| Option                                                 | Pro                                           | Con                                                                                  |
| ------------------------------------------------------ | --------------------------------------------- | ------------------------------------------------------------------------------------ |
| Keep Effect in the browser behind the same lazy facade | No rewrite; typed failures                    | 13.86 MB parsed on every cold dev start; `Layer` leaks into the public mount options |
| Replace with a native promise runtime                  | No runtime library; React-native cancellation | Rewrite of the port, the registry gate and the mount options                         |
| Adopt another async library (RxJS, p-limit, …)         | Smaller than Effect                           | Same cost shape: a runtime larger than the 40 lines we need                          |

## Decision

`src/web/` holds no dependency on `effect`. The data port is a plain interface (`DuckDbService` in `src/web/src/features/data/data-service.ts`) whose methods return promises and take an optional `AbortSignal`.

- **Serialisation** is `AsyncMutex` (`src/web/src/features/data/async-mutex.ts`): a promise chain, so a failed registration never skips the next.
- **Cancellation** is `AbortSignal` end to end: `runQuery` stops reading at the next batch and waits for the read in flight before closing the connection, because duckdb-wasm frees a connection on disconnect and checks no handle afterwards.
- **Failures** are `class extends Error` (`DataError`, `FormatError`, `ColumnError`) with the same constructor object shape the tagged errors had, so `instanceof` and `error.message` read the same.
- **The page's registration gate** settles to `{ ok: true } | { ok: false; error }` instead of an `Exit`; the promise is stored and read by many consumers, so a rejection would be unhandled.
- **Injection** is the service itself: `DuckDbProvider` takes a `db` (a fake in tests and stories) or a `LiveDuckDb` (the wasm runtime it builds and disposes), and `mountWidget` takes a `dataBase` rather than a layer.

## Consequences

- `biac dev` no longer serves the `effect` module graph; the built SPA emits no chunk containing Effect's runtime. The bundle-budget test asserts both.
- A consumer cancels through the same signal it passes down; there is no fiber to interrupt and no `Exit` to unwrap. `runBlock` checks `signal.aborted` in its `catch` to turn an abort into a `loading` result.
- Tests drive the port with `FakeDuckDb` and the live runtime's lazy open through an injected `openDatabase`, so jsdom still needs no Worker or wasm.
- The engine (Node side) keeps its own conventions; this ADR scopes the decision to the browser bundle.
- [ADR-0005](0005-queries-run-client-side-in-duckdb-wasm.md) describes the engine as an Effect `Layer`; its consequence line is superseded by this ADR — the connection is a lazily opened service owned by `DuckDbProvider`.
