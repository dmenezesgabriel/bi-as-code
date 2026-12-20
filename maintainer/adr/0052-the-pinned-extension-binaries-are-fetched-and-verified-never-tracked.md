# ADR-0052 — The pinned extension binaries are fetched and verified, never tracked

Status: accepted
Date: 2026-12-20
Amends: [ADR-0049](0049-bundled-duckdb-extensions-load-from-the-sites-origin.md)

## Context

`@biac/duckdb-extensions` publishes six pinned DuckDB-WASM extension binaries — `parquet`, `httpfs` and `json`, for the `eh` and `mvp` bundles — 8,159,700 B unpacked. A project that installs the package has `biac dev`, `build`, `preview` and `serve` serve them from the site's own origin ([ADR-0049](0049-bundled-duckdb-extensions-load-from-the-sites-origin.md)), so the same bytes have to reach two places: the published tarball, and the working tree of everyone who builds, tests or reads the docs.

As tracked files they were the repository's only binary build artifacts — the three remaining tracked binaries are test fixtures the guard names below. They carried six code-scanning alerts under `BinaryArtifactsID`, most of a 9.23 MiB repository pack (`git count-objects -vH`, 2026-12-20), and about 8 MB on every DuckDB upgrade, in diffs nobody can review. `src/contract/duckdb-extensions.ts` already pins each file's path, byte count and SHA-256, and the engine verifies every file against it before a build writes or a dev server listens — the pinned truth already existed in code; only the transport was wrong.

## Decision

`packages/duckdb-extensions/extensions.json` is the committed manifest: `{ version, revision, files: [{ path, bytes, sha256 }] }`, the single source of truth the fetch reads. A file-snapshot assertion in `test/integration/duckdb-extensions-package.integration.test.ts` derives it from `src/contract/duckdb-extensions.ts`, so the package and the CLI's contract cannot drift; a DuckDB upgrade rewrites it by re-running that assertion with `-u`.

`scripts/fetch-duckdb-extensions.mjs` downloads each entry from `https://extensions.duckdb.org/<path>` — DuckDB's own host, the URL the browser would use — verifies byte count and SHA-256, and writes it to `node_modules/.cache/duckdb-extensions/<path>` and then into the package. Both copies it holds are verified on every run: a mismatch fails with the file, the expected bytes and hash, and the actual ones, instead of replacing or ignoring the copy. A download lands through a `.part` file and is renamed only after verification, so a partial write is never a cache hit. `--base-url`, `--package-dir` and `--cache-dir` exist so tests drive it against a loopback host and the gate never needs the network.

`packages/duckdb-extensions/v1.4.3/` is gitignored. The published package is unchanged: `files` still lists the version directory, `NOTICE` and `README.md`; `extensions.json` stays out; and `prepack` fetches and verifies before npm packs, so the tarball is the same nine files with the same hashes.

The one script runs at every boundary that needs the bytes, each for a different reason:

| Boundary                                                                        | Why it is there                                                                                                        |
| ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `packages/duckdb-extensions` `prepack`                                          | `npm publish` runs lifecycle scripts; a local `npm pack` must not produce an empty package                             |
| `.github/workflows/release.yml`, an explicit step before the extensions publish | A publish that skipped lifecycle scripts still starts from verified files                                              |
| `scripts/gate.sh`, a step before vitest                                         | The unit, integration and e2e tiers, cucumber's shipped-world projects and the browser tier all read the package tree  |
| `test/e2e-browser/global-setup.ts`, before the CLI build                        | A standalone `pnpm test:e2e-browser` and every CI shard are self-sufficient                                            |
| `.github/actions/setup/action.yml`, after the install                           | Covers every CI job, including `deploy.yml`, whose `bin/biac build docs` resolves the package from the repository root |

`scripts/check-tracked-file-sizes.mjs` fails the gate as its first step, and is a step of the CI `gate` job, when the index holds any `*.wasm` or any file over 512 KiB that is not one of three named fixtures: `data/flights.parquet` (822,297 B), `data/warehouse.duckdb` (536,576 B) and `test/e2e-browser/fixtures/warehouse.duckdb` (536,576 B), each a file a test or the example project reads and cannot fetch at build time. 512 KiB sits just above `pnpm-lock.yaml`, the largest tracked text file. The guard names the file, its size, and says to fetch or generate it at build time instead.

## Options considered

| Option                                       | Pro                                                                   | Con                                                                                                                                 |
| -------------------------------------------- | --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Keep the binaries tracked                    | No network at build or install                                        | Six binary-artifact alerts, most of the repository pack, ~8 MB per upgrade, unreviewable diffs                                      |
| Git LFS                                      | The repository pack stays small                                       | Every clone needs LFS, hosted LFS has quotas, `npm pack` still needs the files, and it adds a second transport                      |
| Build the extensions from DuckDB's source    | Fully reproducible from source                                        | A WASM toolchain per release, for bytes DuckDB itself publishes and pins                                                            |
| Fetch and verify from DuckDB's host (chosen) | No tracked binary, exact pinned bytes, one mechanism for every caller | One network round trip on a cold tree                                                                                               |
| Fetch on install (`prepare`/`postinstall`)   | Contributors get the files automatically                              | The Dockerfile installs before `COPY . .`, so the script does not exist yet, and a published tarball must never download at install |

## Consequences

- A cold tree costs one download: measured 2.02 s for 8,159,700 B across six files; a warm tree verifies all six in 0.05 s, and the gate reports the step as 0 s.
- The published package is byte-identical to what it shipped before: the same nine files, whose SHA-256s were compared with `@biac/duckdb-extensions@0.2.0`'s tarball from the registry.
- Offline with a warm cache works; offline with a cold cache fails naming the file and the URL.
- A corrupted cache or package copy is a failure, not a silent re-download: the message names the file and says to remove it to fetch it again. That is deliberate — a copy we hold must always verify.
- A DuckDB upgrade re-runs the manifest snapshot; the fetch script itself needs no change.
- The guard is a policy with three named fixture exemptions: a new large fixture is a deliberate edit to the guard, which is the point.
- A contributor who runs a single test file on a cold tree gets the engine's missing-extension error, which names `node scripts/fetch-duckdb-extensions.mjs`.
