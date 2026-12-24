# SL-120 — the gate's vitest step enforces coverage

Milestone: Phase 22 — Verification quality · State: in-progress · Depends on: — · Closes: —

## Outcome

A line of `src/` that loses its test fails `pnpm gate` at the vitest step it already runs, instead of passing every tier while `coverage.thresholds` sits unread in `vitest.config.ts`.

## Demo

1. Cold start: `pnpm gate` in a clean checkout.
2. The vitest step prints a `text-summary` coverage block and the gate continues — the totals sit at or above the floor in `vitest.config.ts`.
3. Delete one covered branch's test (or raise `coverage.thresholds.lines` by one), re-run the vitest step: it exits non-zero and names the threshold it missed; restore and it passes.

## Who else implements this

**Every reference repo gets a row, including the ones that do not have it.**

| Repo      | Has it  | Entry points                                                                                                              | Approach in one line                                                                                          |
| --------- | ------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| evidence  | ABSENT  | `research_repos/evidence/package.json` (`test:coverage`), `.github/workflows/test.yml`                                    | `test:coverage` exists as a script; CI runs bare `pnpm test`, and no workspace vitest config sets a threshold |
| framework | FULL    | `research_repos/framework/package.json`, `.github/workflows/test.yml`                                                     | `c8 --check-coverage --lines 80 --per-file yarn test:mocha:all` — the CI's own test command carries the floor |
| mosaic    | PARTIAL | `research_repos/mosaic/.github/workflows/test.yml`, `packages/server/duckdb-server/pyproject.toml`                        | `pytest --cov-report=term-missing --cov=pkg` in CI; no `fail_under`, so the number is read by people only     |
| streamlit | PARTIAL | `research_repos/streamlit/frontend/vitest.config.mts`, `Makefile`, `.github/workflows/js-tests.yml`, `lib/pyproject.toml` | Coverage runs with the frontend tests and is uploaded as `json-summary` + `html` artifacts; no thresholds     |

**Count:** 1 of 4 enforces, 2 report without failing, 1 only has the script. Enforcement is the mainstream practice; the one repo that enforces does it in the same invocation as its tests, which is this slice's shape. Nothing here needs inventing.

## Implementation inventory

### framework — the only enforcer

| Concern                  | Files                                                                                                                        |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| Tool and flags           | `research_repos/framework/package.json` — `"test:coverage": "c8 --check-coverage --lines 80 --per-file yarn test:mocha:all"` |
| Where CI calls it        | `research_repos/framework/.github/workflows/test.yml` — `- run: yarn test:coverage`                                          |
| Per-file vs global       | `--per-file` fails any single file under the floor, not just the aggregate                                                   |
| Scope of the denominator | `c8` instruments what mocha loads; unloaded files are absent, not zero — same as our `coverage.all: false`                   |
| Report                   | `c8`'s default text report on failure; the artifact upload is separate                                                       |

### streamlit — collects, never fails

| Concern       | Files                                                                                                                                                               |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Config        | `research_repos/streamlit/frontend/vitest.config.mts` — provider v8, reporters `text-summary`, `json-summary`, `html`, `include`/`exclude`; **no `thresholds` key** |
| CI invocation | `research_repos/streamlit/Makefile` target `frontend-tests` → `cd frontend; yarn testCoverage`; called by `.github/workflows/js-tests.yml`                          |
| CI output     | `.github/workflows/js-tests.yml` uploads `frontend/coverage/coverage-summary.json` and `frontend/coverage`; no step reads them back                                 |
| Python side   | `research_repos/streamlit/lib/pyproject.toml` `[tool.coverage.run]` / `[tool.coverage.report]` with `omit`/`exclude_also`; no `fail_under`                          |

### mosaic — reports per run

| Concern       | Files                                                                                                                                         |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| CI invocation | `research_repos/mosaic/.github/workflows/test.yml` — `pytest --cov-report=term-missing --cov=pkg`, and again for `mosaic_widget` and `vgplot` |
| Configuration | the three `pyproject.toml` under `packages/server/duckdb-server`, `packages/vgplot/widget`, `packages/vgplot/vgplot-python`                   |
| Enforcement   | none — `--cov-report` prints, `fail_under` is never set                                                                                       |

### evidence — the script without the gate

| Concern    | Files                                                                                    |
| ---------- | ---------------------------------------------------------------------------------------- |
| Script     | `research_repos/evidence/package.json` — `"test:coverage": "pnpm -r test -- --coverage"` |
| CI         | `.github/workflows/test.yml` — `pnpm test`, no coverage flag                             |
| Thresholds | none in the workspace vitest configs                                                     |

**Where they disagree:** framework makes the number fail the build in the same command as the tests; streamlit and mosaic print and archive it; evidence does not run it in CI at all. The disagreement is whether coverage is a gate or a report — this slice takes framework's answer, because the backlog row asks for exactly one run that can fail.

## Trade-offs and what we adopt

| Axis             | Options seen (repo → approach)                                                          | Trade-off                                                                                                                                             | Our choice, and why                                                                                                        |
| ---------------- | --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Where it runs    | framework → same command as tests; streamlit → same command; evidence → separate script | A second run doubles the suite's wall time; the same run pays only the instrumentation                                                                | Same run — `pnpm -s exec vitest run --coverage` is `scripts/gate.sh:53` plus one flag. The measurement below is the price. |
| What fails       | framework → `--per-file`; streamlit/mosaic → nothing                                    | Per-file blocks any new file from starting at zero but needs every existing low file raised first; global can be satisfied by one well-covered module | Global, as `vitest.config.ts:58-61` already declares. Per-file is recorded below as a later slice, not smuggled in here.   |
| Floor            | framework → an integer fixed in the command; streamlit → none                           | A floor above today's totals makes the slice a coverage-raising project                                                                               | The measured totals where they sit below the declared 85/75; never lowered afterwards, ratcheted when the tree improves.   |
| Report on a pass | framework → c8 default; streamlit → three reporters                                     | A full text report is hundreds of lines in a passing gate                                                                                             | `text-summary` (four numbers) on the gate; `test:coverage` stays the manual full-`text` path for naming a file.            |

## Measurement (task 1 — this tree, 2026-12-23)

Command A and B run the gate's own step, through `devjob`, alternating so the first cold transform cache does not read as the coverage cost. Host: 8 logical cores, load 1.2–3.2, `MemAvailable` 8.3 GB; peak RSS 3.7–4.0 GB per run.

| Run | Command                                     | Wall time | Exit | Test files | Tests |
| --- | ------------------------------------------- | --------- | ---- | ---------- | ----- |
| A1  | `devjob pnpm -s exec vitest run`            | 284 s     | 0    | 504        | 5944  |
| B1  | `devjob pnpm -s exec vitest run --coverage` | 380 s     | 0    | 504        | 5944  |
| A2  | `devjob pnpm -s exec vitest run`            | 345 s     | 0    | 504        | 5944  |
| B2  | `devjob pnpm -s exec vitest run --coverage` | 378 s     | 0    | 504        | 5944  |

Delta: mean A 314.5 s against mean B 379.0 s — **+64.5 s, +20.5%** (worst pairing +96 s, best +33 s; the spread is the host, not the flag: A1 and A2 differ by 61 s).

Coverage totals (`text-summary`):

| Run | Statements           | Branches           | Functions          | Lines                |
| --- | -------------------- | ------------------ | ------------------ | -------------------- |
| B1  | 93.95% (12287/13077) | 90.02% (7128/7918) | 94.84% (3867/4077) | 95.29% (10765/11296) |
| B2  | 93.95% (12287/13077) | 90.03% (7129/7918) | 94.84% (3867/4077) | 95.30% (10766/11296) |

**Determinism:** the two coverage runs differ by 1 line and 1 branch (0.01 points each), 0 statements and 0 functions. A floor set to the exact measured decimal would sit inside that noise, so the declared 85/75 stands — measured well above both, the row's condition ("where they sit below") does not apply, and no threshold moves this slice.

**Failure path proven** (`devjob pnpm -s exec vitest run --project unit --coverage --coverage.thresholds.lines=99`, the gate's binary with one threshold overridden, 18 s): exit 1, `ERROR: Coverage for lines (85.76%) does not meet global threshold (99%)`. Vitest names the metric, the actual and the floor; no wrapper is needed to turn it into a gate.

## Gap analysis — what we already have vs the references

| Concern                  | Ours today (file)                                                                                   | Best reference (file)                                 | Gap                                                                                                 |
| ------------------------ | --------------------------------------------------------------------------------------------------- | ----------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Thresholds declared      | `vitest.config.ts:52-62`                                                                            | `research_repos/framework/package.json`               | **Present but unreachable** — nothing invokes coverage, so the numbers are never compared           |
| The gate's test step     | `scripts/gate.sh:53` — `pnpm -s exec vitest run`                                                    | `research_repos/framework/.github/workflows/test.yml` | Missing one flag                                                                                    |
| A manual coverage path   | `package.json:71` — `test:coverage`                                                                 | `research_repos/streamlit/Makefile`                   | Present and complete; stays as the full-`text` debugging path                                       |
| CI                       | `.github/workflows/ci.yml:57` runs `pnpm gate`                                                      | `research_repos/framework/.github/workflows/test.yml` | Absent only because the gate lacks the flag; fixing `scripts/gate.sh` fixes CI with no second place |
| Saying it is in the gate | `maintainer/adr/0003-strict-tdd-with-a-per-slice-gate.md:32` lists coverage among the closing gates | —                                                     | The claim is **false today**; this slice makes it true rather than editing the claim                |
| Coverage output          | `.gitignore:4` ignores `coverage/`                                                                  | `research_repos/streamlit/frontend/vitest.config.mts` | Already handled                                                                                     |

State of our implementation: **present but unreachable.** The 85/75 claim in the ledger above never becomes `shipped` for this concern until the gate fails a run below it.

## Deviations

- No `--per-file`. framework fails any single file under 80; our declared thresholds are global, and a per-file floor today would fail dozens of files at once, which is a coverage-raising slice, not this one. Recorded under Open decisions.
- No artifact upload. streamlit archives the report; the gate does not keep a CI artifact for a dev-only suite, and `html` already lands in `coverage/` for a local run.
- No new script. `test:coverage` already exists and keeps working; the gate calls `vitest` with a flag rather than adding a wrapper script, because `bench`/`stryker`-style wrappers here exist only where the flags differ per invocation.

## Open decisions

| Question                                                 | Evidence                                                                                                                                                                 | Decision                                                                                                                |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| Is a global floor enough, or does it need `--per-file`?  | The measured run's per-file distribution lives in `coverage/index.html` (written by B1/B2)                                                                               | Global this slice. Per-file needs every low file raised first; it is a coverage-raising slice of its own, not this one. |
| Does `coverage.all: false` hide untested modules?        | 645 non-test `src/**/*.ts{,x}` files against 543 per-file pages in the HTML report — **102 files (16%) are loaded by no test** and contribute nothing to the denominator | Recorded, unchanged. Turning `all` on drops the totals far below the declared floor and turns this slice into that one. |
| Is v8 coverage deterministic enough for a decimal floor? | B1 against B2: 1 line, 1 branch, 0 statements, 0 functions apart                                                                                                         | No decimal floor. The declared 85/75 stands, because the measured totals sit above both.                                |

## Surface

| Layer  | Files                                                                         |
| ------ | ----------------------------------------------------------------------------- |
| engine | none — no product code changes                                                |
| client | none                                                                          |
| ui     | none                                                                          |
| tests  | `scripts/gate.sh`, `vitest.config.ts` (build configuration, not product code) |

## Agent surface

Not applicable — this is build- and command-time behaviour, the exclusion ADR-0054 accepts. No dev MCP or WebMCP tool reaches the gate, and none should.

## Tasks

- [ ] T1 — Measure: four vitest runs (A/B/A/B), the wall-time delta, the totals, their determinism, and how many `src/**` files no test loads.
- [ ] T2 — Wire `--coverage` into `scripts/gate.sh:53`; set the thresholds to the measured floor wherever it sits below the declared 85/75.
- [ ] T3 — Prove a drop fails: raise a threshold above the measured total in a scratch copy, run the step, confirm non-zero exit and the named shortfall, revert.
- [ ] T4 — Record the fact where it is already claimed: `maintainer/adr/0003-strict-tdd-with-a-per-slice-gate.md:32` and `AGENTS.md` "Let the gates be quiet".
- [ ] T5 — Full `pnpm gate` on the final tree; its vitest step prints the coverage summary.

## Out of scope

- Raising coverage to the declared 85/75 where the measurement sits below them; the floor is the measured number.
- `--per-file` enforcement, and `coverage.all` (untested modules counted as zero).
- `publint`, `axe`, mutation and visual-regression checks — SL-122 to SL-125.
- Uploading a coverage artifact from CI.
