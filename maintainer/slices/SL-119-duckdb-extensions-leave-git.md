# SL-119 — The DuckDB extension binaries leave git, and a fetch verifies them

Milestone: Phase 21 (package split) · State: open · Depends on: SL-118 | — · Closes: —

> Paths below were opened in the session that wrote this PRD (2026-12-20). The slice removes six committed `.wasm` files and replaces them with a verified download; it does not rewrite git history.

## Outcome

A contributor or a release job gets the six pinned DuckDB extensions by running one script that downloads each manifest entry and verifies its byte count and SHA-256, so `packages/duckdb-extensions/` ships the same nine files without any `.wasm` ever being tracked by git, and a guard in the gate and in CI fails if a binary or an oversized file is tracked again.

## Demo

1. Cold start on a tree with no `packages/duckdb-extensions/v1.4.3/`: `node scripts/fetch-duckdb-extensions.mjs` — six downloads, each printed with its bytes and SHA-256, exit 0.
2. Run it again — every file reports `verified` and nothing downloads (idempotent, cache hit).
3. Corrupt one cached file (`printf x >>`), run it — exit 1 naming the file, the expected SHA-256 and the actual one; the script never accepts the file.
4. `cd packages/duckdb-extensions && npm pack --dry-run` — nine files, the six `.wasm` included, the same listing as `@biac/duckdb-extensions@0.2.0` from the registry.
5. `bin/biac dev` on the example project, `?` an offline page: the extensions serve from `/_duckdb/<revision>/` and the page renders; `test/e2e-browser/duckdb-extensions.spec.ts` passes.
6. Commit a deliberately tracked `*.wasm` — `pnpm gate` stops at its first step naming the file and its size; remove it and the gate continues. Do the same for a tracked file over the limit named below.

## Who else implements this

| Repo      | Has it  | Entry points                                                                                                                                                               | Approach in one line                                                                                                                                                                                                                        |
| --------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| evidence  | ABSENT  | —                                                                                                                                                                          | No DuckDB extension files or download step; the app bundles duckdb-wasm and lets it fetch what it needs.                                                                                                                                    |
| framework | PARTIAL | `research_repos/framework/src/duckdb.ts`, `research_repos/framework/src/build.ts`, `research_repos/framework/src/config.ts`, `research_repos/framework/docs/lib/duckdb.md` | Downloads each configured extension at build time into `.observablehq/cache/_duckdb/<origin>/<path>/`, reuses the cache, coalesces concurrent requests, and serves the copy under `/_duckdb`; nothing is committed and nothing is packaged. |
| mosaic    | ABSENT  | `research_repos/mosaic/packages/vgplot/spec/playwright.config.js`                                                                                                          | DuckDB runs on the Node server for tests; the browser coordinator fetches no extensions.                                                                                                                                                    |
| streamlit | ABSENT  | —                                                                                                                                                                          | Python runtime; no DuckDB-WASM extension shipping.                                                                                                                                                                                          |

**Count:** 0 of 4 ship extension binaries in the repository; 1 of 4 (framework) downloads and caches them instead of committing them. Framework's cache-and-verify shape is the one to read; no reference answers the npm-package case, so this slice's packaging decisions are ours and are justified by the order behind it: six `BinaryArtifactsID` code-scanning alerts, a 9.00 MiB repository pack, and ~8 MB of binaries added to history on every DuckDB upgrade.

## Implementation inventory

### framework (the only reference with the capability)

| Concern                        | Files                                                                                                            |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| Data model / schema            | `research_repos/framework/src/duckdb.ts` — extension map, `getDuckDBManifest`, `resolveDuckDBExtension`          |
| Pipeline / execution           | `research_repos/framework/src/build.ts` — where the manifest is built into the client bundle                     |
| Client / state                 | `research_repos/framework/src/duckdb.ts` — `cacheDuckDBExtension`, the `.observablehq/cache` layout              |
| UI entry point                 | — (no UI; the page's DuckDB client consumes the manifest)                                                        |
| Persistence of state           | `.observablehq/cache/_duckdb/<origin>/<path>/<name>.duckdb_extension.wasm`, reused when present                  |
| Empty / error / loading states | `cacheDuckDBExtension` rejects a non-HTTPS URL; concurrent callers share one download promise                    |
| Accessibility specifics        | —                                                                                                                |
| Edge cases it handles          | Cache hit skips the download; URL is the cache key so two sources never collide; a failed download is not cached |
| Verification                   | None — no byte count or checksum is checked, which is the gap this slice closes for us                           |

## Trade-offs and what we adopt

| Axis                               | Options seen (repo → approach)                                                           | Trade-off                                                                                                       | Our choice, and why                                                                                                                                                    |
| ---------------------------------- | ---------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Where the bytes live at build time | framework → `.observablehq/cache/_duckdb`; us → committed in the package                 | A cache is untracked and fast on a warm run; a committed copy needs no network                                  | Cache under `node_modules/.cache/duckdb-extensions/`, and the package directory as the delivery target, so `npm pack` sees the files and git never does                |
| Integrity                          | framework → none; us → bytes + SHA-256 in `src/contract/duckdb-extensions.ts`            | A checksum turns a truncated or substituted download into a named failure                                       | Verify bytes and SHA-256 before writing; never accept an unverified file                                                                                               |
| Single source of truth             | our typed table in `src/contract/duckdb-extensions.ts` vs a JSON manifest in the package | The package is published standalone and cannot import `src/contract`; the contract cannot depend on the package | `packages/duckdb-extensions/extensions.json` is what the script reads and packs; a unit test asserts it equals the typed table, and the derived revision stays in both |
| Fetch timing                       | prepack only vs gate/CI too                                                              | prepack alone leaves tests and the gate without files; CI alone leaves a local `npm pack` empty                 | prepack, an explicit release-workflow step, and the gate/CI fetch, all through the one script                                                                          |

## Gap analysis — what we already have vs the references

| Concern                                   | Ours today (file)                                                                                         | Best reference (file)                                                | Gap                                                                                                                                             |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Manifest (path, bytes, SHA-256, revision) | `src/contract/duckdb-extensions.ts` — typed table, derived `DUCKDB_EXTENSION_REVISION`                    | `research_repos/framework/src/duckdb.ts`                             | Complete, but only in the CLI's contract; the package has no manifest of its own                                                                |
| Fetch and verify                          | absent                                                                                                    | `research_repos/framework/src/duckdb.ts` (download, no verification) | Absent                                                                                                                                          |
| Serving the bytes                         | `src/engine/serve-duckdb-extensions.ts` — verifies each file before serving                               | —                                                                    | Complete                                                                                                                                        |
| Package contents                          | `packages/duckdb-extensions/package.json` `files: ["v1.4.3", "NOTICE", "README.md"]`; six `.wasm` tracked | —                                                                    | Present, but the tracked binaries are the problem                                                                                               |
| Package test                              | `test/integration/duckdb-extensions-package.integration.test.ts` packs the tarball and checks its files   | —                                                                    | Present; it would pass an empty package once the `.wasm` are removed unless the prepack runs first                                              |
| Browser check                             | `test/e2e-browser/duckdb-extensions.spec.ts`                                                              | —                                                                    | Present; needs the files present before it runs                                                                                                 |
| Release publish                           | `.github/workflows/release.yml` line ~100, `npm publish` in `packages/duckdb-extensions`                  | —                                                                    | `npm publish` runs lifecycle scripts by default, so a `prepack` hooks in; it must also be an explicit step so an empty package cannot be packed |
| Tracked-binary guard                      | absent                                                                                                    | —                                                                    | Absent                                                                                                                                          |

## Deviations

- No reference ships or verifies a package of binaries, so the manifest format, cache path and guard are ours. They are recorded in an ADR after the first measurement, not in this PRD.
- The `@biac/duckdb-extensions` package keeps its version-relative layout (`v1.4.3/wasm_<platform>/<name>.duckdb_extension.wasm`); the fetch script writes exactly those paths, because DuckDB's custom-repository protocol appends them.

## Open decisions

| Decision            | Evidence needed                                                                                                                                                                          | Proposed                                                                                                                                             |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Manifest file shape | The package must ship it; the contract must not import it at runtime                                                                                                                     | `extensions.json` with `{ version, revision, files: [{ path, bytes, sha256 }] }`, asserted equal to `DUCKDB_EXTENSION_FILES` by a unit test          |
| Guard byte limit    | Measured today: the largest tracked text file is `pnpm-lock.yaml` (456,571 B); `data/flights.parquet` (822,297 B) and `data/warehouse.duckdb` (536,576 B) are deliberate binary fixtures | Limit 512 KiB (524,288 B), i.e. just above the largest text file, with an explicit exemption list for those two fixtures, each named with its reason |
| Gate placement      | The gate's first step must be cheap and must not need node_modules work                                                                                                                  | A `git ls-files` check as the first step of `scripts/gate.sh`, plus a job step in `.github/workflows/ci.yml` before `pnpm gate`                      |

## Surface

| Layer  | Files                                                                                                                                                                                                   |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| engine | `scripts/fetch-duckdb-extensions.mjs`, `packages/duckdb-extensions/extensions.json`, `packages/duckdb-extensions/package.json` (`prepack`)                                                              |
| client | —                                                                                                                                                                                                       |
| ui     | —                                                                                                                                                                                                       |
| tests  | `test/integration/duckdb-extensions-package.integration.test.ts`, `src/engine/duckdb-extensions.unit.test.ts`, `test/e2e-browser/duckdb-extensions.spec.ts`, a new guard test under `test/integration/` |

## Tasks

- [ ] T1 — Manifest and fetch script: `packages/duckdb-extensions/extensions.json` generated from and asserted against `src/contract/duckdb-extensions.ts`; `scripts/fetch-duckdb-extensions.mjs` downloads from `https://extensions.duckdb.org/<version>/<platform>/<name>.duckdb_extension.wasm` into the package directory through `node_modules/.cache/duckdb-extensions/`, verifies bytes and SHA-256, is idempotent, and fails naming file, expected and actual. Unit and integration tests.
- [ ] T2 — Remove the six `.wasm` from the tree, ignore `packages/duckdb-extensions/v1.4.3/`, add `prepack` and the explicit release step, and wire the fetch before the gate's vitest and browser tiers and in CI. Measure gate time before and after.
- [ ] T3 — Guard: first step of `scripts/gate.sh` and a CI step fail on a tracked `*.wasm` or a tracked file over 512 KiB, naming the file and its size and saying to fetch or generate it at build time; prove it with a deliberate violation, then remove it.
- [ ] T4 — Prove the release: `npm pack --dry-run` lists nine files and the six SHA-256s equal both the manifest and the published `0.2.0` tarball; corrupt-cache failure; browser test passes; docs line on how the binaries arrive; re-record the pack measurement.

## Out of scope

- Rewriting git history — the orchestrator does that after this slice is released, with the loop paused.
- Changing the pinned DuckDB version or the extension set; an upgrade re-runs T1's manifest assertion.
