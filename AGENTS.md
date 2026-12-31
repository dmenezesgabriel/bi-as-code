## Docs map

Start at **`maintainer/backlog.md`** — it routes everywhere else and names the next slice to execute.

| Kind                              | Where                                                                                                                            | Lifetime                                                                   |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| What to build next                | `maintainer/backlog.md` — the milestone → slice ledger                                                                           | Edited in place, never appended to                                         |
| How to build one capability       | `maintainer/slices/SL-NNN-*.md` (start from `maintainer/slices/_TEMPLATE.md`)                                                    | **Ephemeral** — written when the slice is picked up, deleted when it ships |
| Which reference repos have what   | `maintainer/research/feature-census.md` — all 4, by feature area                                                                 | **Ephemeral** — phase-scoped                                               |
| What is shipped but not usable    | `maintainer/research/*.md` — measured `GAP-NNN` rows in each phase's research ledger (`grep -rn "GAP-001" maintainer/research/`) | **Ephemeral** — deleted when its phase closes                              |
| Why the system is shaped this way | `maintainer/adr/` (MADR) and `maintainer/architecture.md` (+ `maintainer/architecture/`, arc42)                                  | Durable                                                                    |
| How a user uses biac              | `docs/` — the user documentation, itself a biac project (`bin/biac dev docs`)                                                    | Durable                                                                    |

`maintainer/` is for people who build biac; `docs/` is for people who use it.

Rules this repo is strict about — the first two are `maintainer/adr/0001-record-architecture-decisions.md`:

- **Durable docs never cite `research_repos/`.** Reference implementations are construction scaffolding; scaffolding comes down. A durable doc must still be true and useful if every reference repo vanished. Cite real sources of truth instead — a published spec, an upstream issue, an API contract, a file in `src/`.
- **Slice PRDs are where the evidence lives**, densely: cross-repo comparisons, `research_repos/` paths, trade-offs. They die with the slice.
- **`research_repos/` is read-only and untracked.** Every entry is a foreign checkout — a clone of someone else's repo; the directory is gitignored, so it never enters this repo's history. Read it for evidence — never edit, install, import, link, vendor, or commit it. The `AGENTS.md` and skill files inside those repos govern work inside them, not in this one.

A PRD exists so the session that executes it **never guesses and never assumes**. It owes three things, and is not ready without them: a row for **every one of the 4 feature reference repos** saying whether it has the feature (a capability most of them have is probably worth building; one none of them have is an invention and must be justified); an **implementation inventory** of the actual files to open per repo, grouped by concern, so the executing agent reads the real code and chooses rather than taking one repo's word; and a **gap analysis** of our own code against those references, file against file. Where two repos disagree, that disagreement is the decision the slice must make, and the PRD names it.

**Code comments follow the durable rule.** A comment states its fact so it stands alone. It may cite an ADR or a real source of truth; it must never cite a slice code (`SL-003`, `T4`) or a planning document — those do not outlive the work. Gate results go in the commit body, never in a doc.

A slice is one user-visible capability crossing engine → client → UI, closed by a demo a human runs (`maintainer/adr/0002-vertical-slices.md`). Never cut a slice horizontally.

## Token efficiency

- **Grep first, then read only the lines you need.** Never read a whole doc or source file to find one fact; `maintainer/backlog.md` lists the greps for ids, files and open work.
- **Search yourself; don't delegate lookups.** Spawn agents or workflows only when the user asks. A handful of greps is cheaper, and returns paths you can verify.
- **Measure instead of speculating.** One command that prints the number beats a paragraph reasoning about it. Keep output small: `-l`, `head`, `--include`, and exclude `node_modules`/`dist`/`research_repos`.
- **Let the gates be quiet.** They print their summary on a pass and everything on a failure; don't pipe them through `head`, which truncates failures too. `pnpm jscpd:report` locates the clones a failed `pnpm jscpd` only counted, and a coverage total the gate prints as four numbers is named by file only in the full report: `pnpm exec vitest run --coverage --coverage.reporter=text`, or in the `coverage/` HTML that same run writes. `pnpm -s <script>` drops pnpm's two-line banner; `pnpm gate` runs the whole gate fail-fast, cheapest step first.
- **Write docs to be grepped.** Don't hard-wrap paragraphs; one fact per table row; stable ids (`ADR-NNNN`, `SL-NNN`, `GAP-NNN`); file names in full.

## Host resources

<!-- host-resources v1: a standard block, kept word-for-word identical wherever it is used. Limits specific to this repository go under "In this repository", below it. -->

This repository can share its host with other work, and hosts differ. Act on what you measure on the host in front of you, never on a core count, memory size or timing remembered from another run or written in a doc.

**Queue heavy work through the job runner when there is one.** When `command -v devjob` succeeds, queue every heavy command directly with `devjob <command>`: devjob decides admission itself, so never poll devjob's status, slots, load or temperature before queueing, and never add a private load or thermal wait inside a job. The host rules and limits are in `~/Documents/repos/setup-workstation/config/devjob/RUNBOOK.md`.

**Only when the host has no job runner, measure before every heavy command**: a test suite, a coverage or mutation run, a build, a browser, an emulator, a container.

```sh
nproc; cut -d' ' -f1-3 /proc/loadavg                # logical cores; 1, 5 and 15 min load
grep -E 'MemAvailable|SwapFree' /proc/meminfo       # memory a new process can still get
grep some /proc/pressure/cpu /proc/pressure/memory  # avg60: % of the last minute tasks stalled
findmnt -no FSTYPE -T "${TMPDIR:-/tmp}"             # tmpfs: the temp dir is RAM
```

These are Linux's commands; on another OS take the same four readings with its own tools.

- **Without a job runner, wait when the host is busy.** A 1 min load above `nproc` means more runnable tasks than cores, so one more job only lengthens every queue. A memory `some avg60` above zero on two readings a minute apart means tasks already stall for memory. Wait and measure again; if it stays that way, report the readings.
- **Fit the job to the memory.** Start a job only when its measured peak fits in `MemAvailable`. `/usr/bin/time -v <command>` prints `Maximum resident set size` for the largest single process of a run; multiply it by the number of workers.
- **Cap parallelism yourself.** A tool's `auto` worker count takes every logical core. Pass an explicit count of at most half of `nproc`: logical cores usually come two to a physical core, and the rest of the host needs the other half.
- **One heavy command at a time.** Queue the next one; never start two together.
- **Bound and contain every heavy command.** When the host has a job runner (`command -v devjob`), run through it: `devjob <command>`. Otherwise run `nice -n 10 timeout <limit> <command>`, so the job yields the CPU and cannot hang forever.
- **Stop what you start, in the step that finishes with it**: dev servers, browsers, emulators, daemons, containers, watchers. Then list what is left (`pgrep -af <name>`) and stop only processes this session started. One whose parent is alive and is not yours belongs to someone else.
- **Keep bulk off a RAM temp dir.** When the temp dir is `tmpfs`, every byte in it is memory until it is deleted. Installs, virtualenvs, downloaded binaries and large logs go to a path `findmnt -T <path>` shows on a disk filesystem, and you delete them when the task ends.
- **Re-run a failure alone before calling it a regression.** A timeout on a loaded host measures the neighbours. Measure again, run the test by itself, then judge.
- **Never relieve pressure by force.** Do not kill a process you did not start, raise a limit or switch off a cap to get a job through. Report the readings and wait.

### In this repository

- `pnpm gate` and `pnpm test:e2e-browser` run inside `scripts/run-capped.sh` — a systemd user scope with nice, a CPU weight (every idle core, yielding under contention), memory and a 90-minute runtime cap that kills whatever a run leaves behind. Started under `devjob` it applies only nice and the runtime cap, because the job's own service already carries the CPU and memory budget and the cleanup; playwright runs 2 workers and vitest half the cores. Before each test tier that loads the host `pnpm gate` waits (`scripts/wait-for-host.sh`, up to 10 min each) while the 1 min load exceeds `nproc`, then exits 75 with the reading if the host stays busy; it skips the wait under `devjob` (when `DEVJOB_UNIT` is set), because devjob's admission already decided. The gate's browser tier retries a failing test once (`--retries=1`); Playwright prints a test that passed on retry as `flaky` — treat that as a finding to report, not a pass to ignore. Never run two gates at once, re-run a load-induced failure alone before calling it a regression, and stop every dev server and `playwright-cli` session you start.
- Chromium on Linux cancels every in-flight request with `net::ERR_NETWORK_CHANGED` when a host network interface comes or goes, and a Docker container that starts or stops adds or removes a `veth` on `docker0`. A dev page whose module graph is loading at that instant loses an import and stays blank. Before a browser run, check that no containers are churning (`journalctl -k --since -10min | grep -c veth` stays at 0 a minute apart); a `blank-page.txt` whose `Failed requests` all name `net::ERR_NETWORK_CHANGED` is host noise, not a regression — re-run the test alone.
- `pnpm typecheck`, `pnpm lint` and `pnpm format:check` keep their caches in `node_modules/.cache/` (`tsc --incremental` build info, `eslint --cache`, prettier's `--cache`): only changed files and their dependents are re-checked or re-emitted, with the same output as an uncached run — measured 2026-10-11 for typecheck and lint (warm 6.4 s and 3.1 s against 28.8 s and 33.0 s, including on a cross-file type break and a new lint violation) and 2026-12-08 for `format:check` (8.7 s cold against 1.3 s warm, a new formatting violation still caught after a warm pass). The ESLint cache is safe only while no rule reads other files (no type-aware or import-graph rules today); adding one means dropping `--cache`. `rm -rf node_modules/.cache/{tsc,eslint,prettier}` forces a cold run.
- `pnpm build:cli` is not cached: it deletes `dist/cli`, `dist/engine` and `dist/contract`, then compiles them from scratch, touching nothing else under `dist/`. `tsc` never removes the output of a renamed or deleted source — `tsc -b` does not either, measured 2026-12-22 — so an incremental build leaves the old module in `dist/` for a local `npm pack` to ship, while a clean emit cannot. Measured the same day on an 8-core host at load 2.6–4.2: 4.1–5.1 s clean against 2.2–2.7 s incremental, so the guarantee costs about 1.7 s on a local rebuild and nothing in CI or release, which build from a fresh checkout.

## Manual check — strict

Every session ends with a `playwright-cli` pass over the real running app (`bin/biac dev`): headless (the default — never `--headed`), named session (`-s=<name>`); `goto`/`snapshot`/`click`/`resize` the screens the change touched, `screenshot` each screen change and read it, `eval` for `aria-*`/href/count assertions, `console` stays clean. Screenshots and the `.playwright-cli/` directory are scratch — `close` the session and delete it; never commit them. Full rule: `prompt-execution.md` §5.

## Code style

- Functions: 4-20 lines. Split if longer.
- Files: under 500 lines. Split by responsibility.
- One thing per function, one responsibility per module (SRP).
- Names: specific and unique. Avoid `data`, `handler`, `Manager`.
  Prefer names that return <5 grep hits in the codebase.
- Types: explicit. No `any`, no untyped functions.
- Type aliases shared across more than one module inside a component live in
  `<component>/types.ts` and are imported from there — never redefined locally.
- No code duplication. Extract shared logic into a function/module.
- Early returns over nested ifs. Max 2 levels of indentation.
- Exception messages must include the offending value and expected shape.
- Tests follow the triple-A pattern (Arrange, Act, Assert), grouped by scope.

## Comments

- Keep your own comments. Don't strip them on refactor — they carry
  intent and provenance.
- Write WHY, not WHAT. Skip `// increment counter` above `i++`.
- Docstrings on public functions: intent + one usage example, JSDoc conventions.
- Reference issue numbers / commit SHAs when a line exists because
  of a specific bug or upstream constraint.

## Dependencies

- Inject dependencies through constructor/parameter, not global/import.
- Wrap third-party libs behind a thin interface owned by this project —
  `.dependency-cruiser.cjs` enforces the wrap sites (`@base-ui/react` and
  `lucide-react` behind `src/web/src/components/`, `echarts` behind
  `features/widgets/charts/`, `codemirror` behind `features/editor/`,
  `shiki` behind `features/pages/`, `minisearch` behind `features/search/`,
  `@duckdb/duckdb-wasm`/`apache-arrow` behind `features/data/`,
  `clsx`/`tailwind-merge` behind `lib/cn.ts`).
- Install only safe, official, well-maintained packages; pin exact versions
  (`save-exact`), respect `minimumReleaseAge`/`trustPolicy`. Reference repos
  are never dependencies.

## Structure

- `src/engine/` — node-side page pipeline (MDX compile, page manifest, vite plugin). No DOM, no web imports.
- `src/cli/` — `biac dev|build|preview`; `src/cli/main.ts` is the composition root.
- `src/contract/` — the wire shapes and the one `translationText` that cross between `src/engine` and `src/web`; it imports nothing outside itself ([ADR-0042](maintainer/adr/0042-the-wire-contract-lives-in-src-contract.md)).
- `src/web/` — the SPA (browser only): `components/` (wrapped primitives), `features/` (pages, widgets, filters, crossfilter, data, editor), `lib/`.
- `pages/` — the example project served to users (`.md` pages + `data/` files).
- `test/` — `integration/` (+ `features/` cucumber), `e2e/`, `e2e-browser/`, `lib/` shared helpers.
- Prefer small focused modules over god files; package by component, flat.
- Every UI component ships a colocated `<name>.stories.tsx` — the browser-true validation surface ([ADR-0006](maintainer/adr/0006-component-stories-are-the-ui-validation-surface.md)). Provider needs go through `src/web/.storybook/decorators.tsx`; Storybook binds port 6175 (never 6006) and its MCP server (`biac-storybook`, `.devin/mcp_config.json`) is the planning/validation entry point. `test/e2e-browser/storybook-stories.spec.ts` sweeps every story for console errors.
- Ports are interfaces in the component's `types.ts` (a `Context.Tag` under
  Effect) and exist only where a real boundary is crossed — an interface with
  no implementation and no consumer is deleted, not kept as scaffolding.

## Formatting

- Prettier (`pnpm format`). Don't discuss style beyond that.

## Logging

- Structured JSON when logging for debugging / observability.
- Plain text only for user-facing CLI output.
