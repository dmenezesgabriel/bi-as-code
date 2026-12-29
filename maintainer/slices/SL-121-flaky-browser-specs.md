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

| Spec                                         | Tests | Repeats | One run       | Batches                                       |
| -------------------------------------------- | ----- | ------- | ------------- | --------------------------------------------- |
| `test/e2e-browser/print.spec.ts`             | 7     | 20      | ~8 min        | 1                                             |
| `test/e2e-browser/live-data-refresh.spec.ts` | 1     | 20      | ~5 min        | 1                                             |
| `test/e2e-browser/sql-queries.spec.ts`       | 10    | 20      | ~15 min       | 1                                             |
| `test/e2e-browser/crossfilter-scale.spec.ts` | 5     | 20      | ~15 min       | 1                                             |
| `test/e2e-browser/mcp-page-control.spec.ts`  | 6     | 20      | ~25 min       | 1                                             |
| `test/e2e-browser/storybook-stories.spec.ts` | 15    | 20      | ~35 min per 5 | 4 (5 repeats each, one 90-minute cap per run) |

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

## Measurement — task 1 (2026-12-24)

Host: 8 logical cores, 1-minute load 1.9 at the first run and 6.9 when the batch closed, with two other repos' `devjob` jobs in slots 1 and 2 throughout; `MemAvailable` 8.9–9.9 GB; swap exhausted (`SwapFree` 0–124 kB) while memory pressure `some avg60` stayed at 0.00. Every run went through `devjob`, one spec per run, nothing else of this repo's beside it.

| Spec                        | Executions                                                                                                             | Failures                                                                                                                                                                                                                                                                                       | Wall                                                     | Rate    |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- | ------- |
| `print.spec.ts`             | 140                                                                                                                    | 0                                                                                                                                                                                                                                                                                              | 540 s                                                    | 0 of 20 |
| `live-data-refresh.spec.ts` | 20                                                                                                                     | 0                                                                                                                                                                                                                                                                                              | 159 s                                                    | 0 of 20 |
| `sql-queries.spec.ts`       | 7 of 200 first attempts under load 7.3-30, all 70 s waits on a page that never painted (0 chart marks or 0 table rows) | no busy-state race in the spec: every non-retrying `allTextContents()` follows a retrying assertion that only the new state satisfies; the failures are the dev-mode first load under CPU starvation (the SPA and worker module graph transformed per request), the same class as task 4 run 2 | none; task 9 re-measures and names the first-load budget |
| `crossfilter-scale.spec.ts` | 100                                                                                                                    | 0                                                                                                                                                                                                                                                                                              | 702 s                                                    | 0 of 20 |
| `mcp-page-control.spec.ts`  | 40                                                                                                                     | 0                                                                                                                                                                                                                                                                                              | 310 s                                                    | 0 of 20 |
| **total**                   | **500**                                                                                                                | **0**                                                                                                                                                                                                                                                                                          | 45 min                                                   |         |

**What it says.** None of the five flakes on an idle host, so no idle-host flake rate exists to improve, and the protocol the backlog row names cannot validate a fix for them. Their recorded failures all happened under load — the gate at load 5.5–8 on 2026-12-23, CI's 2-core runner on 2026-12-24 — which is the condition `AGENTS.md` tells a session to re-run alone before calling it a regression. A fix therefore needs a **deterministic reproduction of the busy state that load creates**, not another 20 quiet runs: a page whose bridge cannot answer inside its deadline, a data write the watcher has not acknowledged, a table the page has not mounted. `print.spec.ts` is the exception: its one recorded idle-host flake was the positional read `5500636f` already fixed, and 140 first-attempt runs confirm it.

## Measurement — task 2 (2026-12-24)

Host: the same 8 logical cores. 1-minute load 2.86 at the sizing run, 6.7–9.3 at the four batches; CPU pressure `some avg60` 2.0 at the start and 20–27% of each run's wall spent stalled on CPU. `MemAvailable` 9.1–9.3 GB, `SwapFree` 28–128 kB while memory pressure stayed at `some avg60` 0.00. Every run through `devjob` with a free slot, one spec per run, nothing else of this repo's beside it. Deviations from the protocol table, each measured rather than assumed: `node_modules/.cache/storybook-vite` was deleted before **every** run, not once, because a warm cache has already paid the optimization and cannot reproduce CI's cold job; `--reporter=list` replaced the config's `dot`, as CI's own storybook job uses; and one single cold repeat ran first to size the batches (482 s), which fixed 5 repeats ≈ 35 min per run against the 70-minute `DEVJOB_MAX_SEC=4200` budget. A 20-repeat run would be ~140 min, so the batching the protocol assumes is confirmed and needed.

| Run    | Repeats | Cache   | Exit  | Wall     | Tests | Failures | Rate      |
| ------ | ------- | ------- | ----- | -------- | ----- | -------- | --------- |
| sizing | 1       | deleted | 1     | 482 s    | 15    | 2        | 2 of 15   |
| 1      | 5       | deleted | 1     | 34.1 min | 75    | 2        | 2 of 75   |
| 2      | 5       | deleted | 1     | 36.6 min | 75    | 2        | 2 of 75   |
| 3      | 5       | deleted | 1     | 35.5 min | 75    | 2        | 2 of 75   |
| 4      | 5       | deleted | 1     | 34.9 min | 75    | 2        | 2 of 75   |
| total  | 21      |         | 1 × 5 | 149 min  | 315   | 10       | 10 of 315 |

Ten failures, all the same two tests, and always the first repeat a cold server answers:

| Repeat                                                    | Test       | First story       | Messages, in order                                                                                                                                                                             |
| --------------------------------------------------------- | ---------- | ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| first after a cold start                                  | shard 1/10 | `app--default`    | `504 (Outdated Optimize Dep)` × 3, `TypeError: Failed to fetch dynamically imported module: http://localhost:6175/src/App.stories.tsx`, `render never reached a terminal phase within 30000ms` |
| first after a cold start                                  | shard 2/10 | `app--dark-theme` | `504 (Outdated Optimize Dep)` × 2, the same `TypeError`, the same 30 s timeout                                                                                                                 |
| repeats 2–5 of every run, every shard after the first two | —          | —                 | pass                                                                                                                                                                                           |

Probe of the optimizer on one cold start, read from `node_modules/.cache/storybook-vite/deps/_metadata.json` at three points:

| Point                                             | Optimized entries            |
| ------------------------------------------------- | ---------------------------- |
| after `/index.json` answers                       | 0                            |
| after the first story, `components-button--ghost` | 48                           |
| after `app--default`                              | 48 — the App story adds none |

One cold start logged four `Vite [optimizer] bundling dependencies…` runs. Of the 48 entries, 19 are what the include list already names, **11 are packages this repo imports and the include list omits** — `@codemirror/lang-html`, `@codemirror/lang-markdown`, `@codemirror/lang-sql`, `@codemirror/state`, `@codemirror/theme-one-dark`, `@codemirror/view`, `codemirror`, `@tanstack/react-router`, `clsx`, `minisearch`, `tailwind-merge` — and the rest are React and Storybook's own. `effect` is listed and never optimized: no `src/web/src` file imports it, and `src/web/.storybook/prebundled-deps.unit.test.ts:54` only asserts that every imported package is listed, never that every listed package is imported.

**What it says.** The sweep does flake on this host, deterministically, on a cold cache, at load 2.86 with no other job of any repo running: **5 of 5 cold server starts lost the same two shards, and all 16 repeats that began after the first in the same server passed.** T1's five quiet specs and any warm-cache reading of this one cannot see it, which is why the class survived 20-repeat measurements. The three-point probe read `_metadata.json` too early to see the startup pass: the optimizer's own log (T3) shows the crawl finishing before the first story request and 48 entries bundled in ~2 s, so the first story does not pay for the graph. What the failures do come from is a _later_ re-optimization, which T3's `DEBUG=vite:deps` run names. CI's storybook job was cold on every attempt, so this was that flake. T3's measurable conditions: a cold start must answer its first story request with no `504 (Outdated Optimize Dep)`, and nothing may re-optimize while the sweep runs.

## Measurement — task 3 (2026-12-24)

One cold start with `DEBUG=vite:deps`, the shard visited the instant the server answered `/` — the condition that lost shards 1/10 and 2/10 in T2. It reproduced the failure deterministically in 1 min 58 s, shard 1/10 red.

| Point in the run                | Optimizer log (`vite:deps`)                                                   | Effect on the sweep                                                |
| ------------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `/` answered                    | crawl ends, 48 entries bundled, `dependencies optimized`                      | requests during that window are held: no `504`                     |
| +30 s, `app--default` rendering | `new dependencies found: lucide-react/icons/{arrow-up,calendar,arrow-down,…}` | re-optimize, `delaying reload as new dependencies have been found` |
| +45 s                           | `new dependencies found: @testing-library/react`                              | another re-optimize, another browser hash                          |
| every later repeat              | nothing                                                                       | passes                                                             |

Each re-optimization replaces every optimized dependency's URL, so requests already in flight answer `504 (Outdated Optimize Dep)` and the story's lazy import fails. **First wrong place:** the include list named `lucide-react`'s root while `src/web/src/components/page-icon-catalog.ts` and `icons.tsx` import 76 `lucide-react/icons/*` subpaths, and named nothing for `@testing-library/react`, which the story harnesses load (`src/web/src/features/chrome/router-harness.tsx`).

Variants, each on a deleted `node_modules/.cache/storybook-vite`, each with the same shard 1/10 run at `--retries=0`:

| Prebundle list                                                     | Entries | `/` answered | Optimized | Re-optimizations | Shard 1/10                                                                           |
| ------------------------------------------------------------------ | ------- | ------------ | --------- | ---------------- | ------------------------------------------------------------------------------------ |
| 19 hand-written families (before)                                  | 48      | 2.4 s        | 2.0 s     | 2                | red: `504` ×3, `App.stories.tsx` fails                                               |
| one `lucide-react/icons/*` glob (Vite's experimental pattern)      | 51      | 4.5 s        | 6.6 s     | 2                | red: the pattern does not expand for this package, so every icon is still discovered |
| 76 icons named, SPA list shared (`src/web/app-prebundled-deps.ts`) | 127     | 4.7 s        | 6.3 s     | 0                | green                                                                                |

The glob is the slower _and_ broken form: it leaves 51 entries, and Vite resolves the pattern to nothing for a package whose deep imports come from a directory export (`"./icons/*": "./dist/esm/icons/*.mjs"`, 2,322 modules, which `expandGlobIds` does not enumerate here).

20 first-attempt repeats on a cold cache, deleted before every run, one run at a time through `devjob`:

| Run   | Repeats | Exit | Wall     | Tests | Failures |
| ----- | ------- | ---- | -------- | ----- | -------- |
| 1     | 5       | 0    | 38.6 min | 75    | 0        |
| 2     | 5       | 0    | 33.4 min | 75    | 0        |
| 3     | 5       | 0    | 28.7 min | 75    | 0        |
| 4     | 5       | 0    | 31.5 min | 75    | 0        |
| total | 20      | 0 ×4 | 132 min  | 300   | 0        |

Those four batches ran on the branch tip before `3ef4ca0c` (#111) landed. On the committed tree (`ed211449`, master plus #111's `main.ts`), a cold start with the same script: 127 entries, `/` answered at 10.2 s and `dependencies optimized` at 13.3 s at load 17–46 (the host was shared), 0 re-optimizations, 0 unresolved entries, and shard 1/10 green in 4.2 min.

**What #111 changes for T3.** #111 moved the gate's and CI's sweep to a stamped static build (`BIAC_STORYBOOK_STATIC=1`), which runs no dep optimizer at all, and its own commit body measures the dev-server variants: dev server on master 0/10 pass with 10/10 runs hitting `504`, dev server plus this prebundle list 10/10 with 0 `504`, static build 10/10. So the optimizer flake no longer reaches the gate by that route; this list is what makes the dev-server sweep — `pnpm storybook` for authoring and `/mcp`, and any run without the static flag — deterministic, and the unit test is what keeps the list from drifting again.

`src/web/.storybook/prebundled-deps.unit.test.ts` is the guard: it reads every value import, re-export and dynamic import of the SPA source and the preview annotations with Vite's parser, and fails both ways — `react-dom/server` added to `src/web/src/lib/cn.ts` reports "add these to STORYBOOK_PREBUNDLED_DEPS", and `"effect"` added to the list reports "drop these from STORYBOOK_PREBUNDLED_DEPS" — in 191 lines, against the 300 the first version needed with its own import-graph walker.

## Measurement — task 4 (2026-12-28)

Root cause, read from vite 8's bundled chokidar: `change` is throttled per path on its leading edge — `_throttle(EV_CHANGE, path, 50)` at `node_modules/vite/dist/node/chunks/node.js:12194`, and `_throttle` at `:12225` returns `false` for every later event for that path inside the window. A save that truncates its file first is therefore reported while the file is 0 bytes, which `dataUpdateFor` treats as "refreshes nothing", and the write that fills it is the event chokidar swallows. Nothing re-read the file, so an open page kept the rows it already had and the spec's 15 s wait expired.

| Reported to the engine                               | Before the fix                       | After the fix                                          |
| ---------------------------------------------------- | ------------------------------------ | ------------------------------------------------------ |
| a save that truncated the file (0 bytes)             | nothing pushed, nothing re-read      | the version is read, then re-read once past the window |
| the write filling it, < 50 ms later                  | dropped by the change throttle, lost | the re-read pushes the new mtime                       |
| a second save inside the window after a reported one | dropped, the first version kept      | the re-read pushes the second                          |
| the write landing > 50 ms later                      | emitted and pushed                   | pushed; the re-read finds no move and pushes nothing   |

**Why there is no browser-level reproduction of that ordering.** Which of the two events the watcher reads first is a race a spec cannot control, and the same write passes in both trees whenever the read lands after the fill — a test that cannot fail is not evidence. The ordering is pinned where it belongs, with an injected scheduler: `src/engine/data-file-refresh.unit.test.ts` and `src/engine/data-file-refresh.property.test.ts` (the recheck fires only past `WATCHER_CHANGE_THROTTLE_MS`, pushes at most once more, and announces exactly the pushes that returned a version). The browser spec waits on the server's acknowledgment instead of hoping.

**First wrong place.** The data-file branch of `src/engine/hot-update-plugin.ts` answered a change with one push and no re-read, while the project-file path already rechecks the same dropped event (`recheckAfterWatcherThrottle` in `src/engine/missed-write-recheck.ts`, applied at `src/engine/project-context.ts:109`). `recheckSince` is that recheck seeded with the version the change itself saw, and `src/engine/data-file-refresh.ts` owns "push now, then look again once the window has closed".

**The acknowledgment.** `src/engine/hot-update-plugin.ts` logs `data update <served path>` for every push — the target a loader generates, not the loader source — and `test/lib/write-until-logged.ts` matches it, so `test/e2e-browser/live-data-refresh.spec.ts` writes through `rewriteUntilServerLogs` and rewrites a copy the server never acknowledged. `test/integration/data-update.integration.test.ts` proves the line names the served path: with the plugin's data branch reverted, its new assertion fails with `expected [] to include 'data update data/x.csv'` while its two neighbours pass.

**Demo, run by the agent in the real app** (`bin/biac dev . --port 5181`, `playwright-cli` headless at 1440×900, then 375×812): `/weekly-review` read 355 orders; the Region filter set to West re-read 140 and wrote `?region=West`; copying `test/e2e-browser/fixtures/orders-first-100.parquet` over `data/orders.parquet` made the same figure read 20.0 with the filter chip and chart intact and `window.__mark` unchanged (no reload); emptying the file and filling it 20 ms later — the truncate-then-write save that the change throttle swallows — put it back to 140 the same way. The server logged `data update data/orders.parquet` once per push (2 lines for 3 writes), which is the acknowledgment the spec now waits on. The 375×812 layout is unchanged.

20 first-attempt repeats of `test/e2e-browser/live-data-refresh.spec.ts`, `--retries=0 --workers=1`, one run alone through `devjob`:

| Run | Repeats | Exit | Wall     | Tests | Failures | Admission                                                   |
| --- | ------- | ---- | -------- | ----- | -------- | ----------------------------------------------------------- |
| 1   | 20      | 1    | 36.5 min | 20    | 1        | load 7.80 (8 cores), host stalled on CPU 31% of the wall    |
| 2   | 5       | 1    | killed   | 5     | 4        | load 8.08, host stalled on CPU 51%; devjob's 4200 s cap hit |

Run 1 is the rate: **19 of 20 first attempts passed**. Its one failure is not the write: `pickWeeklyReviewRegion` reached `await expect(region).toBeEnabled()` (so the page had its data) and then `region.click()` never became actionable — `Test timeout of 230000ms exceeded`, with the failure snapshot showing the page fully rendered (Amount `38 – 44`, Region `Select Region`). Nothing was written yet at that point.

Run 2 was killed by the job's runtime cap and is not a rate: its 4 failures are all the _first_ load, before any write — `expect(toBeEnabled)` on the Region combobox at its 70 s timeout, page stuck on `Loading…`, no console error, no failed request. A diagnostic spec on the same host measured why: `biac dev` booted at 00:51:53 and vite served `duckdb-browser-eh.worker.js` at 00:52:58, 65 s later, so the browser had not yet asked for the worker when the 70 s expectation closed; every repeat failed the same way on a host that stalled on CPU 51% of the wall. The first load of the SPA plus the worker's module graph is a per-server dev-mode transform (`src/web/vite.config.ts` pre-bundles no worker), so a host at 8 runnable tasks per core stretches it past every budget in `playwright.config.ts`.

**What this leaves for T9.** The write path fixed here is no longer the failing step in either run; the two shapes that remain are the dev-mode first-load transform under CPU starvation (Run 2, and the `Loading…` step T1 could not reproduce at idle) and one hung click on a rendered page (Run 1). T9 re-measures with the protocol on this tree and names whichever survives; no timeout in `playwright.config.ts` moves for either.

## Measurement — task 5 (2026-12-29)

The settle wait was the candidate, and the first wrong place was inside it, not in the app: `test/e2e-browser/crossfilter-probe.ts` inferred "settled" from one boolean across every worker connection, and timed activity from outgoing requests and paints only.

| Probe evidence                                           | Before                                                | After                                                             |
| -------------------------------------------------------- | ----------------------------------------------------- | ----------------------------------------------------------------- |
| three charts query at once (pool size 4)                 | one `open` boolean, the first stream end clears it    | one entry per connection, cleared on that connection's stream end |
| a fetch answered 2.5 s after the others (starved worker) | the answer is never counted, nothing reads as pending | the query stays open until its answer, the answer moves the clock |
| `activityCount` after `waitForSettled` returned          | 46, then 68 once the late rows landed (red)           | equal across the observation window (green)                       |

The reproduction is app-independent and deterministic: `holdNextAnswer(page, "distance", 2500)` posts the next fetch of that fence's connection 2.5 s late — the shape a 2-core CI runner produces when one worker computes while the others have ended. The spec asserts its own premise (`heldAnswers` is 1, so it cannot pass vacuously), then that no request, answer or paint follows the settle, then that every histogram reads the released range.

Measured on this host, alone through `devjob`, one spec per run:

| Run                             | Command                                                                                                                                                                                    | Exit | Wall    | Result                                          |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---- | ------- | ----------------------------------------------- |
| red (before the fix)            | `DEVJOB_MAX_SEC=900 devjob pnpm -s exec playwright test test/e2e-browser/crossfilter-scale.spec.ts -g "the settle wait waits out a query the worker answers late" --workers=1 --retries=0` | 1    | 2.1 min | `Expected: 46, Received: 68` on `activityCount` |
| green (the new test alone)      | the same command on the fixed tree                                                                                                                                                         | 0    | 42.4 s  | 1 passed                                        |
| green (the whole spec, 6 tests) | `DEVJOB_MAX_SEC=2400 devjob pnpm -s exec playwright test test/e2e-browser/crossfilter-scale.spec.ts --retries=0`                                                                           | 0    | 6.5 min | 6 passed                                        |

Admission: load 7.6 at the red run and 7.6–16.7 across the batch, host stalled on CPU 31–34% of each run's wall, `MemAvailable` above 24 GB. Under that load the spec's own gesture numbers moved with the host, not with the helper: the 60-step slider drag measured `dragMs` 42,580, `releaseToSettledMs` 1,724, median query 1,099–1,102 ms per chart (against 5,657 / 71 / 99–117 ms at idle), and every issued query still completed with nothing abandoned.

## Measurement — the two CI flakes of 2026-12-27

Both were reported by name and reproduced here before any edit; neither is fixed by a raised timeout or a retry.

**1. `test/integration/translations-plugin.integration.test.ts` > "a project without translations.yaml" > "recompiles a page naming a key once the file is created".** The test rewrote `translations.yaml` every second for up to 10 s because the dev server cannot be asked whether it is ready to report the file. Measured on this host at load 7.6–27.7: the file alone failed 2 of 35 runs with the recorded assertion (`expected 0 to be greater than 0`, 10,055 ms), and every _passing_ run needed the second write (`~1001 ms` to invalidate). A probe of the watcher on the failing run shows the project root in `getWatched()` and **no event at all** for ten creations: chokidar registers a path that does not exist yet asynchronously, through its parent, and a creation that lands before that registration is ready is never reported. Re-adding the absent path after boot reproduced the loss 7 of 20 times — the registration is the defect, not the timing.

The first wrong place is `src/engine/dev-server-plugin.ts`: the engine asked a watcher for a path it could not stat. Its own fix is the mechanism this pipeline already uses for a fragment or a component that does not exist yet — watch the directory, not the absent path — and the directory watch must be installed synchronously, which `fs.watch` is and chokidar is not: `src/engine/file-appearance-watch.ts` reports the file appearing or disappearing, ignores content changes (the module watcher hot-updates those), and closes on the plugin's `closeBundle`. `chokidar`'s registration stays for edits, including projects where no page reads the file yet.

| Evidence                                            | Before                                                         | After                                                                           |
| --------------------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| one creation, immediately after the server boots    | 2 of 35 runs never reported it; passing runs needed 1–3 writes | 15 of 15 runs report it from the single write                                   |
| the same file, with chokidar's registration removed | the creation is never reported                                 | 5 of 5 runs report it — the directory watch is the one that does                |
| `src/engine/file-appearance-watch.unit.test.ts`     | —                                                              | 5 tests: create, edit ignored, delete then recreate, closed, other file ignored |

**2. `src/web/src/features/pages/markdown-page.unit.test.tsx` > "MarkdownPage" > "renders chart widgets through the component map, bound by name".** The test renders three chart widgets from the component map; those are `lazyChart` components (`src/web/src/features/pages/lazy-chart.tsx`), so echarts and every option builder arrive through one dynamic import (`chart-family-loader.ts`). Measured on this host at load 8.9-22.9: that import alone takes **8,869 ms**, and the test failed **5 of 5** runs with `Test timed out in 5000ms` — CI's failure — because the import is paid inside a 5 s test budget. It is not the entry animation: with the file taking the import first the test then passed 5 of 5 at 2.3-4.2 s, and rendering in the app's paper state (`data-printing`, which `chartOptionForPaper` turns into no entry animation) brought it to 1.1-1.6 s over 3 of 3 runs. The first wrong place was the test's own ordering; `await loadChartFamily()` now runs with the file, outside every test budget, and the assertion renders in that real no-animation state. No timeout moved, nothing skipped.

## Measurement — task 6 (2026-12-29)

20 first-attempt repeats of `test/e2e-browser/sql-queries.spec.ts` (`--repeat-each=20 --retries=0 --workers=2`), one run alone through `devjob`; host load 7.3 at the start and up to 30 during it, CPU-stalled 32% of the wall, `MemAvailable` 2.6 GB peak for the run.

| Executions | Failures | Rate  | Wall  |
| ---------- | -------- | ----- | ----- |
| 200        | 7        | 3.5 % | 1.4 h |

All seven failures are the same shape and none is a busy-state read:

| Test                                                                      | Assertion that failed                                    | Observed                                |
| ------------------------------------------------------------------------- | -------------------------------------------------------- | --------------------------------------- |
| `saving queries/region_orders.sql updates weekly-review in place` ×2      | `expect(readyCharts(page)).toHaveCount(12)` at 70 s      | 0 for 85 polls — the page never painted |
| `a broken query file shows the error state of the chart that reads it` ×2 | the same helper                                          | the same                                |
| `allocation page queries the config-declared channels table` ×2           | `expect(result.getByRole("row")).toHaveCount(4)` at 70 s | 0 rows for the whole budget             |
| `{{params.region}} binds the URL search param through a prepared arg`     | the same row count                                       | 0 rows                                  |

**What it says.** No assertion in this spec reads through a busy state: every non-retrying read (the `allTextContents()` comparisons at lines 62, 93, 126, 140, 159–166, 180) follows a retrying assertion that can only pass on the new state — a changed row count on the same table, or a fresh page load — so a table kept `aria-busy` on its previous rows cannot satisfy it. What fails instead is the dev server's first load under CPU starvation: the SPA and its worker module graph are transformed per request in dev mode, and 7 of 200 pages did not finish within 70 s. That is the same class as task 4's run 2 (vite served the DuckDB worker 65 s after boot), and it is named for task 9 rather than patched here: no assertion changes and no timeout moves for a page that never rendered.

## Root-cause ledger

One row per spec, filled by measurement: the symptom from the baseline run, the first place the run goes wrong, and the fix. A raised timeout, an added retry, a skip or an excluded file is not a fix.

| Spec                        | Symptom (baseline)                                                                                                                                                                                                                                                                                 | First wrong place                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Fix                                                                                                                                                                                                                                                                                                                                                                                                                      |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `print.spec.ts`             | 0 of 20                                                                                                                                                                                                                                                                                            | none — the positional read that flaked 1 in 6 idle was fixed in `5500636f`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | none; T8 records the rate                                                                                                                                                                                                                                                                                                                                                                                                |
| `live-data-refresh.spec.ts` | 0 of 20 at idle; recorded failures were watcher reads that landed on the truncate half of a save                                                                                                                                                                                                   | vite 8's bundled chokidar emits one `change` per path per 50 ms and drops the rest (`_throttle(EV_CHANGE, path, 50)`), so the write that fills a truncated file is swallowed, and `dataUpdateFor` correctly refuses a 0-byte file — the version that arrived after it was never pushed and nothing re-read the file. The spec also never asked the server whether it saw the write (`copyFileSync` once, line 45)                                                                                                                                                                                                                                           | `src/engine/data-file-refresh.ts` reads the version the change saw, pushes it, and re-reads once past `WATCHER_CHANGE_THROTTLE_MS` through `recheckSince` (`src/engine/missed-write-recheck.ts`), pushing what moved; `src/engine/hot-update-plugin.ts` logs `data update <served path>` for every push and `live-data-refresh.spec.ts` writes through `rewriteUntilServerLogs` with `loggedPath: "data/orders.parquet"` |
| `sql-queries.spec.ts`       | 0 of 20                                                                                                                                                                                                                                                                                            | not yet reproduced                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | reproduce the busy state its assertions race with, then gate on it                                                                                                                                                                                                                                                                                                                                                       |
| `crossfilter-scale.spec.ts` | 0 of 20                                                                                                                                                                                                                                                                                            | `test/e2e-browser/crossfilter-probe.ts`'s settle predicate held one `open` boolean for every connection: the pool (`src/web/src/features/data/connection-pool.ts`, 4 connections) gives each concurrent chart its own, so the first chart to finish flipped `open` false while another chart's worker was still computing. It also timed "activity" from outgoing requests and paints only, so an answer arriving late never moved the quiet clock. Measured on a loaded host (load 7.6–16.7, median query 1.1 s against 99–117 ms idle): the injected 2.5 s late answer left `waitForSettled` returning 46 activities in, with the late rows landing at 68 | per-connection open set (a connection is busy from its opening request until the stream end of its last fetch or its `DISCONNECT`), answers recorded with their arrival time and counted as activity by both `isQuiet` and `activityCount`; `crossfilter-scale.spec.ts` pins it with `holdNextAnswer` (one chart's fetch posted 2.5 s late) and asserts the activity count does not move after the settle returns        |
| `mcp-page-control.spec.ts`  | 0 of 20                                                                                                                                                                                                                                                                                            | not yet reproduced. `src/engine/agent-bridge.ts:57` gives every page-control method 2000 ms (`SQL_TIMEOUT_MS` 10 s covers only `run_query`/`run_console_query`) while the page may be mid-query when the call arrives                                                                                                                                                                                                                                                                                                                                                                                                                                       | reproduce a page-control call against a busy page, then fix the first wrong place                                                                                                                                                                                                                                                                                                                                        |
| `storybook-stories.spec.ts` | 5 of 5 cold server starts lost shards 1/10 (`app--default`) and 2/10 (`app--dark-theme`): `504 (Outdated Optimize Dep)` ×2–3, `TypeError: Failed to fetch dynamically imported module: …/src/App.stories.tsx`, `render never reached a terminal phase within 30000ms`; all 16 later repeats passed | The startup crawl does finish first (48 entries, ~2 s, no `504` while it runs). Mid-sweep, `new dependencies found` re-optimizes and changes the browser hash under requests already in flight: first `lucide-react/icons/{arrow-up,calendar,arrow-down,…}` — the include list named `lucide-react`'s root while `page-icon-catalog.ts` and `icons.tsx` import 76 `lucide-react/icons/*` subpaths — then `@testing-library/react` from the story harnesses                                                                                                                                                                                                  | `src/web/.storybook/prebundled-deps.ts` is the SPA's own list (`src/web/app-prebundled-deps.ts`, shared with `vite.config.ts`) plus every bare specifier the SPA and its stories request, icons named one by one; `prebundled-deps.unit.test.ts` reads the source with Vite's parser and fails in both directions. Cold start: 127 entries, one optimize pass, 0 re-optimizations                                        |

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

- [x] T1 — Baseline: the five non-storybook specs, 20 first-attempt repeats each, one `devjob` run per spec; record exit, wall time and every failure with its assertion.
- [x] T2 — Baseline: `test/e2e-browser/storybook-stories.spec.ts`, 20 repeats in 4 batches of 5, on a cold `node_modules/.cache/storybook-vite`.
- [x] T3 — Fix the storybook sweep's root cause; prove it with 20 clean repeats on a cold cache.
- [x] T4 — `test/e2e-browser/live-data-refresh.spec.ts`: reproduce the unacknowledged data write as a failing test, then make it pass by waiting on the server's acknowledgment (`test/lib/write-until-logged.ts`).
- [x] T5 — `test/e2e-browser/crossfilter-scale.spec.ts`: the settle predicate tracked one open flag for every pooled connection and never timed answers; `holdNextAnswer` reproduced the late re-query (red 46 -> 68 activity after the settle), the per-connection probe fixed it (green 6 of 6 tests).
- [x] T6 — `test/e2e-browser/sql-queries.spec.ts`: 20 first-attempt repeats recorded 7 failures of 200, every one a page that never painted; the spec has no busy-state race, and no edit follows.
- [ ] T7 — `test/e2e-browser/mcp-page-control.spec.ts`: reproduce a page-control call made against a busy page (the 2000 ms deadline at `src/engine/agent-bridge.ts:57`) as a failing test, then fix it where it first goes wrong — not by raising the deadline.
- [ ] T8 — `test/e2e-browser/print.spec.ts`: 0 of 20 closes this task with the recorded rate and no edit; a failure names its fix first.
- [ ] T9 — After-measurement with T1/T2's commands, `failOnFlakyTests: true` in `playwright.config.ts`, the exit-1 flake proof, the Known-debt row, and a full `pnpm gate` on the final tree.

**Note (2026-12-27).** PR #111 moved the gate's story sweep to a stamped static build ([ADR-0006](../adr/0006-component-stories-are-the-ui-validation-surface.md) amended), so T3 (the Storybook prebundle list) must be re-measured on the new master before any of it is reapplied. The unfinished T3/T4 work is saved on branch `backup/sl-121-wip`.

## Out of scope

- `test/e2e-browser/docs-every-page.spec.ts` and `test/e2e-browser/docs-filters.spec.ts`, whose Known-debt rows name a slice only if they recur on an idle host; T1/T2 record them if they surface.
- Quarantining a flaky test with a marker or a skip, which streamlit does and this slice rejects.
- Raising `DEFAULT_TIMEOUT_MS`, `PER_STORY_BUDGET_MS` or the per-test `timeout` in `playwright.config.ts`.
