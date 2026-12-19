# SL-118 — biac's package carries only what every project needs; DuckDB's extensions are an opt-in package

Milestone: Phase 21 — Micro-kernel monorepo · State: open · Depends on: SL-101 · Closes: part of GAP-103

## Outcome

`@biac/cli`'s tarball drops the 8,156,271 B of pinned DuckDB extension binaries into a second package, `@biac/duckdb-extensions`, which a project installs only when it cannot reach DuckDB's extension host; with it installed `biac dev`, `build`, `preview` and `serve` serve the same checksum-verified extensions same-origin as today, and without it the browser fetches them from `https://extensions.duckdb.org` as it did before SL-101.

## Demo

Run by the agent with `playwright-cli` (prompt-execution.md §5) unless a step names a human.

1. `pnpm -s build:cli && npm pack --dry-run --json --ignore-scripts`: record `size`, `unpackedSize`, `files.length`.
2. Without the package: in an on-disk scratch project (not tmpfs), `npm install <repo>/biac-cli-0.2.0.tgz`, then `npx biac build && npx biac preview` on a page reading a `.parquet` file: the page renders, the console is clean, and the network log shows requests to `https://extensions.duckdb.org`.
3. With the package: `npm install -D <repo>/packages/duckdb-extensions`, repeat step 2 with outbound blocked through `page.route(...route.abort())`: 0 requests to the extension host, every extension request answered under `/_duckdb/fe408f28/…`, page renders, console clean.
4. `npx biac serve` under the deploy guide's documented CSP: the recorded policy lets the no-package project load extensions from the host only when `connect-src` names it, and the package project needs only `'self'`.
5. `npm install` footprint of the packed tarball in a scratch directory: `du -sb node_modules`, top 20 by size, deleted afterwards; GAP rows written.

## Who else implements this

| Repo      | Has it  | Entry points                                                                                                                                                                     | Approach in one line                                                                                                                                                                                                                                                              |
| --------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| evidence  | PARTIAL | `research_repos/evidence/pnpm-workspace.yaml`, `research_repos/evidence/core/package.json`, `research_repos/evidence/cli/package.json`                                           | Two private pnpm workspace packages (`@evidence/core`, `@evidence/cli`) built by `pnpm -r`, nothing published and no optional asset package; no `extensions.duckdb.org` string exists anywhere in the checkout, so its browser never loads a DuckDB extension from a host either. |
| framework | PARTIAL | `research_repos/framework/package.json`, `research_repos/framework/src/config.ts` (`normalizeDuckDB`, `normalizeDuckDBSource`)                                                   | One published package `@observablehq/framework` 1.13.4; per-project extension config resolves to `https://extensions.duckdb.org/` or the community host at runtime — the exact "no package installed" default this slice restores.                                                |
| mosaic    | PARTIAL | `research_repos/mosaic/package.json`, `research_repos/mosaic/packages/mosaic/core/package.json`, `research_repos/mosaic/packages/mosaic/core/src/connectors/wasm.ts` (~line 125) | Lerna monorepo publishing `@uwdata/mosaic-core` and siblings; its DuckDB-WASM connector calls `duckdb.getJsDelivrBundles()`, so wasm bundles come from the jsDelivr CDN, never from the site's origin.                                                                            |
| streamlit | PARTIAL | `research_repos/streamlit/lib/pyproject.toml` (`[project.optional-dependencies]` ~line 106), `research_repos/streamlit/lib/MANIFEST.in`                                          | One wheel with static assets bundled (`recursive-include streamlit/static`); heavy integrations live behind extras (`snowflake`, `pdf`, `auth`, `charts`) a user installs only when needed.                                                                                       |

**Count:** 0 of 4 ship a separate optional package for a runtime asset. 3 of 4 show an adjacent pattern — multi-package workspace release in evidence and mosaic, opt-in extras in streamlit — and framework is the host-fetch default that must keep working. The slice combines two patterns each reference already uses, so it is not an invention.

## Implementation inventory

### Ours

| Concern                           | Files                                                                                                                                                                                                           |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Binary tree and licence           | `duckdb-extensions/v1.4.3/wasm_mvp/{httpfs,parquet,json}.duckdb_extension.wasm`, `duckdb-extensions/v1.4.3/wasm_eh/{httpfs,parquet,json}.duckdb_extension.wasm`, `NOTICE` (~line 27 names DuckDB's MIT licence) |
| Pin, repository path, checksums   | `src/contract/duckdb-extensions.ts`                                                                                                                                                                             |
| Source dir, checksum verify, copy | `src/engine/duckdb-extensions.ts`                                                                                                                                                                               |
| Dev-server middleware             | `src/engine/serve-duckdb-extensions.ts`, `src/engine/dev-server-plugin.ts`                                                                                                                                      |
| Build emission                    | `src/engine/build-output-plugin.ts` (~line 60 `copyDuckDBExtensions(dir)`), `src/cli/commands/static-plugins.ts` (~line 87 documents `build/_duckdb/`)                                                          |
| Browser install and load          | `src/web/src/features/data/extension-boot.ts`, `src/web/src/features/data/duckdb-live.ts` (~lines 82-89, 160-178)                                                                                               |
| How the browser learns the URL    | `extensionRepositoryUrl(dataBase)` in `src/web/src/features/data/extension-boot.ts`                                                                                                                             |
| Package manifest                  | `package.json` (`files` includes `"duckdb-extensions"`), `pnpm-workspace.yaml` (`packages: ["src/web"]` today)                                                                                                  |
| Release                           | `.github/workflows/release.yml` (`publish` job, `environment: npm`, OIDC provenance, `npm publish` ~line 92), `release-please-config.json`, `.release-please-manifest.json`                                     |
| Budget and e2e proof              | `test/integration/package-manifest.integration.test.ts`, `test/e2e-browser/duckdb-extensions.spec.ts`                                                                                                           |
| Docs                              | `docs/pages/ship/deploy-on-aws.md` (~lines 71-79 CSP and `connect-src` rationale)                                                                                                                               |

### evidence

| Concern                    | Files                                                                                                                                                                          |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Workspace and packages     | `research_repos/evidence/pnpm-workspace.yaml`, `research_repos/evidence/package.json`, `research_repos/evidence/core/package.json`, `research_repos/evidence/cli/package.json` |
| Build and test per package | `research_repos/evidence/package.json` (`test`, `check`, `cli:build` scripts)                                                                                                  |

### framework

| Concern                 | Files                                                                                          |
| ----------------------- | ---------------------------------------------------------------------------------------------- |
| Extension configuration | `research_repos/framework/src/config.ts` (`normalizeDuckDB`, `normalizeDuckDBSource`)          |
| Published package shape | `research_repos/framework/package.json` (`files`), `research_repos/framework/src/libraries.ts` |

### mosaic

| Concern                | Files                                                               |
| ---------------------- | ------------------------------------------------------------------- |
| Monorepo release       | `research_repos/mosaic/package.json` (`build`: `lerna run build`)   |
| WASM bundle resolution | `research_repos/mosaic/packages/mosaic/core/src/connectors/wasm.ts` |
| Package shape          | `research_repos/mosaic/packages/mosaic/core/package.json`           |

### streamlit

| Concern             | Files                                                                             |
| ------------------- | --------------------------------------------------------------------------------- |
| Optional extras     | `research_repos/streamlit/lib/pyproject.toml` (`[project.optional-dependencies]`) |
| Bundled wheel files | `research_repos/streamlit/lib/MANIFEST.in`                                        |

**Disagreement the slice decides:** framework and mosaic fetch their runtime assets from a public host at page load (DuckDB's extension host, jsDelivr); streamlit and evidence keep what the user needs inside what they ship or install. Ours must be both: the host fetch stays the default, same-origin serving is what the opt-in package buys.

## Trade-offs and what we adopt

| Axis                     | Options seen                                                                 | Trade-off                                                                                     | Our choice, and why                                                                                                           |
| ------------------------ | ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Discovery of the package | mosaic: CDN URL; framework: vendor host; streamlit: extras in the manifest   | A dependency edge installs 8 MB for everyone; probing the project installs it only on request | Resolve from the project's own `node_modules` at boot; no `dependencies` or `optionalDependencies` edge on `@biac/cli`.       |
| Behaviour without it     | fail with an install hint; fall back to the host                             | Failing is safe for locked-down sites but breaks the pre-SL-101 default                       | Fall back to DuckDB's host and document the CSP difference; a blocked host then looks exactly like pre-SL-101.                |
| Where the binaries live  | inside `@biac/cli`; second package                                           | Second package needs discovery, a budget and a release job                                    | Second package: the 8,156,271 B tree is what makes the tarball heavy and most projects never need it.                         |
| Release shape            | one release-please package; multi-package                                    | Multi-package config touches the working release path                                         | Multi-package release-please with a per-package publish job, both on the reviewer-gated `npm` environment.                    |
| Browser fallback signal  | build-time define; runtime probe of `/_duckdb/…`; 404 fallback in the client | Build-time define needs the SPA build to know; a runtime probe costs one request              | Decided in T2 after reading `src/engine/dev-server-plugin.ts` and `src/engine/build-output-plugin.ts`; measured, not assumed. |

## Gap analysis — what we already have vs the references

| Concern                     | Ours today (file)                                     | Best reference (file)                                | Gap                                                                                           |
| --------------------------- | ----------------------------------------------------- | ---------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Same-origin extension serve | `src/engine/serve-duckdb-extensions.ts`               | none — framework fetches the host, mosaic the CDN    | Present and complete; kept as-is when the package is installed.                               |
| Pin and checksum            | `src/contract/duckdb-extensions.ts`                   | none                                                 | Complete; moves with the binaries, still verified.                                            |
| Package weight              | `package.json` `files` includes `"duckdb-extensions"` | streamlit extras; mosaic/evidence multi-package      | Absent: one tarball carries everything. GAP-103's 2,639,996 B / 10,311,363 B shrinks here.    |
| Absent-host fallback        | `extension-boot.ts` always installs from same origin  | `research_repos/framework/src/config.ts` (host URLs) | Absent since SL-101: a project without the package would fail, not fall back.                 |
| Second package release      | `.github/workflows/release.yml` publishes one package | mosaic `lerna run build`; evidence workspace filters | Absent: release-please config has one package (`.`) and one `npm publish`.                    |
| Install footprint knowledge | none                                                  | none                                                 | Absent: no measurement of what a user's `node_modules` costs; recorded as new GAP rows in T7. |

## Deviations

- No CDN or vendor-host default is introduced for projects that do install the package; same-origin stays the only path there (mosaic's jsDelivr and framework's host URLs are the no-package path only).
- `@biac/cli` keeps `@biac/duckdb-extensions` as a workspace **devDependency** for this repository's own tests and builds; consumers get no edge at all, not even `optionalDependencies`.

## Open decisions

- The browser fallback signal (build-time define versus runtime probe) — evidence in T2, one line in the ADR for this slice's release shape if the choice outlives it.
- Whether `serve` reads the project's install at request time or at build time, since a `build/` made with the package exists while the serving project has it removed — measured in T2 with a build-then-remove check.

## Surface

| Layer  | Files                                                                                                                                              |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| engine | `src/engine/duckdb-extensions.ts`, `src/engine/serve-duckdb-extensions.ts`, `src/engine/dev-server-plugin.ts`, `src/engine/build-output-plugin.ts` |
| client | `src/web/src/features/data/extension-boot.ts`, `src/web/src/features/data/duckdb-live.ts`                                                          |
| cli    | `src/cli/commands/static-plugins.ts`, command wiring for `dev`, `build`, `preview`, `serve`                                                        |
| pkg    | `packages/duckdb-extensions/package.json`, `packages/duckdb-extensions/NOTICE`, `pnpm-workspace.yaml`, `package.json`                              |
| tests  | `test/e2e-browser/duckdb-extensions.spec.ts`, `test/integration/package-manifest.integration.test.ts`, new footprint and release-config tests      |
| docs   | `docs/pages/ship/deploy-on-aws.md`                                                                                                                 |

## Tasks

- [x] T1 — Create `packages/duckdb-extensions` (binaries, checksum manifest inputs, DuckDB MIT notice, `package.json`), add it to `pnpm-workspace.yaml`, drop `duckdb-extensions` from `@biac/cli`'s `files`, and make the repo's own build/dev tests still find the tree through the workspace devDependency. No behaviour change: gate green.
- [x] T2 — Resolve the package from the project at `dev`, `build`, `preview` and `serve`; serve same-origin with checksums when present, and restore the pre-SL-101 host default when absent (client and CLI agree on one signal; build-then-removed case measured).
- [x] T3 — e2e: with the package installed, blocked outbound shows 0 requests to the extension host; without it, requests go to the host and the page still renders; the CSP test stays truthful for both.
- [x] T4 — Release plumbing: release-please multi-package config and a publish job for `@biac/duckdb-extensions` with npm provenance on the reviewer-gated `npm` environment; no publish attempted; learnings recorded for SL-107 (Phase 21 D5).
- [x] T5 — Re-measure tarball and unpacked size of `@biac/cli` by the budget test's method, lower `MAX_PACKED_BYTES` and `MAX_UNPACKED_BYTES` to the new reading plus the usual margin, and add the same budget to the new package.
- [x] T6 — Docs: the deploy guide's CSP difference (`connect-src` needs `https://extensions.duckdb.org` without the package) and a "Behind a proxy that blocks extensions.duckdb.org" section whose install line is `pnpm add -D @biac/duckdb-extensions`.
- [x] T7 — Install-footprint ledger: fresh on-disk scratch, `npm install` the packed tarball, total `node_modules` size and top 20 packages, then delete the directory; add GAP rows (GAP-110 onward) for lucide-react, source maps, duplicate apache-arrow and anything `biac build` never loads, each with a measured alternative and its own follow-up candidate. No code change beyond the ledger.

## Out of scope

- Publishing `@biac/duckdb-extensions` — needs the maintainer's npm credentials and trusted-publishing setup; the ship commit states what to configure.
- Trimming lucide-react, source maps or a dependency copy — each accepted saving becomes its own follow-up row with its measurement (T7), not part of this slice.
- The micro-kernel workspace layout and kernel extraction — SL-107 onward; this slice only adds the one package the size evidence already justifies.
- Any change to how `docs/` itself is built or served.
