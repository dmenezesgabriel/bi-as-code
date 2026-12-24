# SL-121 — the six flaky browser specs stop failing, and a flake fails the gate

Milestone: Phase 22 — Verification quality · State: in-progress · Depends on: SL-120 · Closes: —

## Outcome

`pnpm gate` fails when one of the six browser specs that recur as flaky needed a retry, instead of reporting the retry as a pass — and each of those six passes 20 consecutive first-attempt runs alone on an idle host.

## Demo

1. Cold start: `pnpm install`, then `devjob --status` shows a free slot.
2. For each spec in the table below: `DEVJOB_MAX_SEC=4200 devjob pnpm -s test:e2e-browser test/e2e-browser/<spec>.spec.ts --repeat-each=20 --retries=0` exits 0 with no `✘` line.
3. `playwright.config.ts` carries `failOnFlakyTests: true`; a scratch spec whose single test fails once and passes on retry, run with `--retries=1`, exits 1 and the report names it `flaky` — the gate's own retry (`scripts/gate.sh:69`) therefore cannot hide one.
4. `devjob pnpm gate` exits 0 and its e2e-browser tier prints no `flaky`.

## Measurement protocol — identical before and after

One spec per run so an exit code is attributable, each run alone on the host through `devjob` (a measured run must not share the host with another repo's suite). `--retries=0` makes every failure a first-attempt failure, which is what a flake rate counts: `--retries=1` would report a second-attempt pass as the only evidence of the flake.

| Spec                                         | Tests | Repeats | One run | Batches                                       |
| -------------------------------------------- | ----- | ------- | ------- | --------------------------------------------- |
| `test/e2e-browser/print.spec.ts`             | 7     | 20      | ~8 min  | 1                                             |
| `test/e2e-browser/live-data-refresh.spec.ts` | 1     | 20      | ~5 min  | 1                                             |
| `test/e2e-browser/sql-queries.spec.ts`       | 10    | 20      | ~15 min | 1                                             |
| `test/e2e-browser/crossfilter-scale.spec.ts` | 5     | 20      | ~15 min | 1                                             |
| `test/e2e-browser/mcp-page-control.spec.ts`  | 6     | 20      | ~25 min | 1                                             |
| `test/e2e-browser/storybook-stories.spec.ts` | 15    | 20      | ~10 min | 4 (5 repeats each, one 90-minute cap per run) |

The worker count is the tier's own (`playwright.config.ts:34`, `workers: 2`); nothing is pinned lower, because the gate runs it that way and a single-worker measurement would not reproduce the gate. The storybook spec is batched only because one 20-repeat run exceeds `scripts/run-capped.sh`'s 90-minute runtime cap.

## Who else implements this

**Every reference repo gets a row, including the ones that do not have it.** None of them turns a flaky test into a failing build; two retry, one quarantines per test, two run no browser suite at all.

| Repo      | Has it  | Entry points                                                                                                                              | Approach in one line                                                                                                                                                 |
| --------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| evidence  | ABSENT  | `research_repos/evidence/package.json`                                                                                                    | 268 `*.test.ts` files, `"test": "pnpm -r test"` (vitest workspace); no Playwright, no browser e2e, no retry configured, so no flake survives a green run as a record |
| framework | ABSENT  | `research_repos/framework/package.json`                                                                                                   | mocha in node under `c8`; no browser suite, so no flake class at all                                                                                                 |
| mosaic    | PARTIAL | `research_repos/mosaic/packages/vgplot/spec/playwright.config.js`                                                                         | Playwright with `workers: 1`, `retries: process.env.CI ? 2 : 0`, no `failOnFlakyTests`: a flake is retried and the run still passes                                  |
| streamlit | PARTIAL | `research_repos/streamlit/Makefile`, `research_repos/streamlit/e2e_playwright/conftest.py`, `research_repos/streamlit/lib/pyproject.toml` | pytest + pytest-rerunfailures; 15 `@pytest.mark.flaky(reruns=…)` markers quarantine a named test, and the Makefile passes `--reruns 0` so only a marker retries      |

**Count:** 0 of 4 fails a build on a flake; 2 of 4 retry, 1 of those also quarantines per test. The disagreement is what a retry means: mosaic's global `retries: 2` hides the class, streamlit's marker names the test that is allowed to hide. This slice takes neither: the flake has to stop, and the switch that makes a remaining one fatal is Playwright's own `failOnFlakyTests`.

## Implementation inventory

### mosaic — the retry that hides the class

| Concern              | Files                                                                                                   |
| -------------------- | ------------------------------------------------------------------------------------------------------- |
| Runner configuration | `research_repos/mosaic/packages/vgplot/spec/playwright.config.js` — `workers: 1`, `retries: CI ? 2 : 0` |
| Suite shape          | `research_repos/mosaic/packages/vgplot/spec/test/` — `visual*.test.js` matched by `testMatch`           |
| Server under test    | the same file's `webServer` array: vite on 5173 and `duckdb-server` on 3000, both `reuseExistingServer` |

### streamlit — the per-test quarantine

| Concern            | Files                                                                                                                            |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| Marker declaration | `research_repos/streamlit/lib/pyproject.toml:185` — the `markers` list, `flaky` among them                                       |
| Marker use         | `research_repos/streamlit/e2e_playwright/conftest.py:1395-1398` — `get_closest_marker("flaky")`, its `reruns` kwarg              |
| Invocation         | `research_repos/streamlit/Makefile:596` and `:719` — `--reruns 0` plus `--tracing retain-on-failure`, so the marker owns retries |
| Marker density     | 15 `@pytest.mark.flaky` call sites under `research_repos/streamlit/e2e_playwright/`                                              |

### evidence, framework — the absence

| Repo      | Evidence of absence                                                                                                                                                            |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| evidence  | `grep -rln "playwright\|@vitest/browser" --include=package.json research_repos/evidence` returns nothing; `package.json` runs `pnpm -r test` with vitest's default retries (0) |
| framework | `research_repos/framework/package.json` runs `mocha --timeout 30000` over `test/build/test/**/*-test.js`; no browser runner is installed                                       |

## Trade-offs and what we adopt

| Axis                | Options seen (repo → approach)                                                                     | Trade-off                                                                                                                   | Our choice, and why                                                                                                                                    |
| ------------------- | -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| What a retry means  | mosaic → global `retries: 2`; streamlit → per-test `flaky` marker; ours today → gate `--retries=1` | A global retry keeps a busy host from failing a run and hides a real race; a marker needs a human to notice the flake first | Neither: fix the race, then `failOnFlakyTests: true` makes the survivor fatal. A flake we cannot reproduce 20/20 is not shipped as a pass              |
| Reproduction count  | streamlit → none recorded; mosaic → none                                                           | 20 repeats is ~3.5 h for the storybook sweep and minutes for the rest                                                       | 20 first-attempt runs alone per spec, from the backlog row; a rate, not an anecdote                                                                    |
| Where the fix lives | mosaic → none; streamlit → none                                                                    | A test-side wait hides a product race; a product-side deadline change widens every caller                                   | The first place the run goes wrong, per spec; `src/engine/agent-bridge.ts` is product code and only changes with a product reason (see Open decisions) |

## Gap analysis — what we already have vs the references

| Concern                            | Ours today (file)                                                                                                                                                                 | Best reference (file)                                             | Gap                                                                                                                                      |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| A flake is visible at all          | `playwright.config.ts:43` — `retries: CI ? 2 : 0`; `scripts/gate.sh:69` — `--retries=1`                                                                                           | `research_repos/mosaic/packages/vgplot/spec/playwright.config.js` | **Present but unreachable**: a retried pass is a pass, so no run records the flake. `failOnFlakyTests` is absent                         |
| A readiness helper per page        | `test/e2e-browser/dev-server.fixture.ts` (`resultTables`), `test/e2e-browser/weekly-review.ts` (`openWeeklyReview`), `test/e2e-browser/crossfilter-gestures.ts` (`openScalePage`) | —                                                                 | Present and partial: `openWeeklyReview` waits only for the options a caller passes, and `live-data-refresh.spec.ts:39` passes none       |
| A write the server acknowledged    | `test/lib/write-until-logged.ts` (`rewriteUntilServerLogs`, `PAGE_SWAP_LOGGED_PATH`)                                                                                              | —                                                                 | Present but unused by the data-file spec: `test/e2e-browser/live-data-refresh.spec.ts:45` calls `copyFileSync` once and hopes            |
| A settled optimizer before a sweep | `src/web/.storybook/prebundled-deps.ts`, `src/web/.storybook/vite-cache.ts`                                                                                                       | —                                                                 | Partial: the prebundle list is incomplete and nothing waits for a re-optimization to finish; CI flaked on it 2026-12-24 (Open decisions) |
| A named deadline for a page call   | `src/engine/agent-bridge.ts:57` — `DEFAULT_TIMEOUT_MS = 2000`, `SQL_TIMEOUT_MS = 10_000` for `run_query`/`run_console_query`                                                      | —                                                                 | The 2000 ms covers every page-control method including `open_page` and `list_filters`, with no readiness signal from the page itself     |

State of our implementation: **present but unreachable** for flake detection; **partial** for the readiness helpers, which exist but are not applied by every spec that needs them.

## Root-cause ledger

One row per spec, filled by measurement: the symptom from the baseline run, the first place the run goes wrong, and the fix. A raised timeout, an added retry, a skip or an excluded file is not a fix.

| Spec                        | Symptom (baseline)                                                                                                                                                                            | First wrong place                                  | Fix                                        |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- | ------------------------------------------ |
| `print.spec.ts`             | pending                                                                                                                                                                                       | pending                                            | pending (positional read fixed `5500636f`) |
| `live-data-refresh.spec.ts` | pending                                                                                                                                                                                       | pending                                            | pending                                    |
| `sql-queries.spec.ts`       | pending                                                                                                                                                                                       | pending                                            | pending                                    |
| `crossfilter-scale.spec.ts` | pending                                                                                                                                                                                       | pending                                            | pending                                    |
| `mcp-page-control.spec.ts`  | pending                                                                                                                                                                                       | pending                                            | pending                                    |
| `storybook-stories.spec.ts` | known: `504 (Outdated Optimize Dep)` ×5 then `TypeError: Failed to fetch dynamically imported module: …/src/App.stories.tsx` (CI 2026-12-24 02:22, shards 1/10 and 2/10, both green on retry) | pending: Vite's dep optimizer re-running mid-sweep | pending                                    |

## Surface

| Layer  | Files                                                                                                                                                                          |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| engine | `src/engine/agent-bridge.ts` only if the measurement puts the first wrong place there                                                                                          |
| client | `src/web/.storybook/main.ts`, `src/web/.storybook/prebundled-deps.ts` only if the storybook root cause is there                                                                |
| ui     | none — no rendered change                                                                                                                                                      |
| tests  | the six spec files, `test/e2e-browser/dev-server.fixture.ts`, `test/e2e-browser/weekly-review.ts`, `test/lib/write-until-logged.ts`, `playwright.config.ts`, `scripts/gate.sh` |

## Agent surface

Not applicable — this is test and build configuration; no dev MCP or WebMCP tool reaches a test run, and none should ([ADR-0054](../adr/0054-a-capability-ships-its-agent-surface-in-the-same-slice.md)'s build- and command-time exclusion).

## Tasks

- [ ] T1 — Baseline: the five non-storybook specs, 20 first-attempt repeats each, one `devjob` run per spec; record exit, wall time and every failure with its assertion.
- [ ] T2 — Baseline: `test/e2e-browser/storybook-stories.spec.ts`, 20 repeats in 4 batches of 5, on a cold `node_modules/.cache/storybook-vite`.
- [ ] T3 — Fix the storybook sweep's root cause; prove it with 20 clean repeats on a cold cache.
- [ ] T4 — Fix `test/e2e-browser/live-data-refresh.spec.ts`'s root cause, RED first.
- [ ] T5 — Fix `test/e2e-browser/crossfilter-scale.spec.ts`'s root cause, RED first.
- [ ] T6 — Fix `test/e2e-browser/sql-queries.spec.ts`'s root cause, RED first.
- [ ] T7 — Fix `test/e2e-browser/mcp-page-control.spec.ts`'s root cause, RED first.
- [ ] T8 — `test/e2e-browser/print.spec.ts`: 0 of 20 closes this task with the recorded rate and no edit; a failure names its fix first.
- [ ] T9 — After-measurement with T1/T2's commands, `failOnFlakyTests: true` in `playwright.config.ts`, the exit-1 flake proof, the Known-debt row, and a full `pnpm gate` on the final tree.

## Out of scope

- `test/e2e-browser/docs-every-page.spec.ts` and `test/e2e-browser/docs-filters.spec.ts`, whose Known-debt rows name a slice only if they recur on an idle host; T1/T2 record them if they surface.
- Quarantining a flaky test with a marker or a skip, which streamlit does and this slice rejects.
- Raising `DEFAULT_TIMEOUT_MS`, `PER_STORY_BUDGET_MS` or the per-test `timeout` in `playwright.config.ts`.
