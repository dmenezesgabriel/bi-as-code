# ADR-0049 — Bundled DuckDB extensions load from the site's own origin

Status: accepted
Date: 2026-12-18
Amended by: [ADR-0052](0052-the-pinned-extension-binaries-are-fetched-and-verified-never-tracked.md) — the binaries are fetched and verified, never tracked

## Context

DuckDB-WASM reads parquet and JSON through extensions it fetches on first use, and S3 secrets through `httpfs`. `src/web/src/features/data/bundles.ts` already self-hosts the wasm module and worker, but the extension binaries are not in `@duckdb/duckdb-wasm`'s `dist/`: with auto-load on, the browser requests `https://extensions.duckdb.org/v1.4.3/wasm_<platform>/<name>.duckdb_extension.wasm`. A site behind a restrictive Content-Security-Policy or a network that blocks that host cannot read parquet, and the documented policy had to allow the host as a third-party request of unknown bytes.

DuckDB exposes a custom extension repository: `INSTALL <name> FROM '<repository-root>'` fetches `<repository-root>/v<version>/wasm_<platform>/<name>.duckdb_extension.wasm` and records it in the engine's extension directory; `LOAD <name>` activates it. The root may carry a path segment before `v<version>`.

## Decision

The pinned DuckDB v1.4.3 extensions `parquet`, `httpfs` and `json` for both `eh` and `mvp` bundles ship as files in `duckdb-extensions/`, inside the published `@biac/cli` package. `src/contract/duckdb-extensions.ts` is the single manifest: version, platforms, names, each file's path, byte length and SHA-256, and a revision derived from that manifest.

- `src/engine/duckdb-extensions.ts` verifies every file's size and SHA-256 before any build writes or dev server listens; `biac build` copies the verified tree to `build/_duckdb/<revision>/v1.4.3/wasm_<platform>/<name>.duckdb_extension.wasm`. `biac dev` serves the same tree from a verified middleware (`src/engine/serve-duckdb-extensions.ts`), and `biac preview`/`biac serve` serve the build copy. The revision segment makes long-lived caching safe.
- `src/web/src/features/data/extension-boot.ts` runs after `db.open()` and before any page query or source attach: for each shipped name it executes `INSTALL "<name>" FROM '<dataBase>_duckdb/<revision>'` then `LOAD "<name>"`, and finally `SET GLOBAL autoinstall_known_extensions = false` and `SET GLOBAL autoload_known_extensions = false`. The repository resolves under the same data base as `data/`, so the SPA, a configured `base` and an exported widget module each find the files served for their origin.
- `package.json` ships `duckdb-extensions/`; `NOTICE` carries DuckDB's MIT attribution; `test/integration/package-manifest.integration.test.ts` holds the measured packed and unpacked size budget.

Checksums are checked against the shipped package by tests, build and dev startup, not again inside the browser: DuckDB's extension installer owns the fetch, and duplicating it would bypass the native custom-repository mechanism. Changing an extension file requires updating the manifest, its revision, the package budget and this decision only if the set or mechanism changes.

## Options considered

| Option                                                           | Pro                                                             | Con                                                                                           |
| ---------------------------------------------------------------- | --------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Leave DuckDB auto-load from `extensions.duckdb.org`              | No package bytes                                                | A third-party network request every first page view; fails under a strict CSP or blocked host |
| Allow the extension host in CSP                                  | No code                                                         | Unknown bytes at runtime; the site is not self-contained                                      |
| Download extensions into a build cache like Observable Framework | Smaller package                                                 | The build machine contacts the extension host and can drift if upstream changes a file        |
| Ship pinned binaries and use DuckDB's custom repository          | Offline build and browser; one native mechanism for all bundles | About 8.2 MB unpacked, verified and versioned with the package                                |

## Consequences

- A built, previewed or dev-served site needs no request to `extensions.duckdb.org`; `connect-src 'self'` is enough for local data, and a remote source only adds its own origin.
- An extension not in the shipped set fails with DuckDB's missing-extension error instead of being fetched from the public host; adding one means pinning its two platform binaries, extending the manifest and notice, and updating the budget.
- The shipped extension set is tied to the pinned `@duckdb/duckdb-wasm` version; upgrading the engine requires re-measuring the DuckDB version, the extension bytes and their checksums.
- A cross-origin exported widget module fetches extension files from the publishing origin, so `biac preview`/`biac serve` grant the listed `embed.dataOrigins` CORS access on `_duckdb/` alongside `data/`, `widgets/` and `assets/`.
- `biac preview` reads `BIAC_RESPONSE_HEADERS` too (ADR-0048), so the documented policy with the extension host removed can be checked locally.
