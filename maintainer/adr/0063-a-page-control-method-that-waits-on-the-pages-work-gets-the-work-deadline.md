# ADR-0063 — A page-control method that waits on the page's own work gets the work deadline

Status: accepted
Date: 2026-12-29
Relates to: [ADR-0054](0054-a-capability-ships-its-agent-surface-in-the-same-slice.md)

## Context

The dev MCP page-control methods went through one bridge with two deadlines: 2000 ms for every method, and 10 s for `run_query` and `run_console_query`, because a cold DuckDB boots its worker before the first statement answers and an interaction deadline would cut that short.

`open_page` and `reload_page` wait on the page's own work as well. The browser handler for `open_page` awaits `router.navigate(route)`, which resolves after the destination page's module has loaded and the navigation has committed. Measured on a loaded host (load 7.8–30 on 8 cores) in `test/e2e-browser/mcp-page-control.spec.ts`:

| Measured                                            | Value                                                                     |
| --------------------------------------------------- | ------------------------------------------------------------------------- |
| 20 first attempts of the spec, before               | 11 passed, 29 failed (`The open biac page did not answer within 2000 ms`) |
| `router.navigate` cold, `/regional-orders`          | 1,868 ms                                                                  |
| `router.navigate` cold, `/weekly-review`            | 2,658 ms                                                                  |
| `router.navigate` warm, `/regional-orders`          | 822 ms                                                                    |
| `router.navigate` warm, `/weekly-review`            | 894 ms                                                                    |
| Answer arrival for the timed-out calls (bridge log) | 3,154 ms and 3,041 ms after the send                                      |

The answers do arrive: the page is working, not hung. The 2000 ms interaction deadline is a contract about a page that does not respond, and it was being applied to a method whose answer is the page's own navigation.

## Decision drivers

- A method that answers with an interaction's outcome (`set_filter`, `list_filters`) must still fail fast: a page that is gone or hung must not hold an agent for 10 s.
- A method that waits on the page's work must not be cut off while that work is legitimate: a cold engine, a cold route chunk, a first render.
- One place decides a deadline; the set is named for what it means, not for one method that happened to need it first.

## Options considered

| Option                                                       | Pro                                                                 | Con                                                                                           |
| ------------------------------------------------------------ | ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Raise `DEFAULT_TIMEOUT_MS` to 10 s for every method          | One constant                                                        | An unresponsive page holds every call, including ones that need no work                       |
| Add `open_page`/`reload_page` to a work-waiting set (chosen) | One rule: the answer waits on the page's work, so the deadline does | Two budgets stay, but each names a class                                                      |
| Prewarm the route's module server-side before the call       | Keeps 2000 ms                                                       | Warm navigation still measured 822–894 ms on a loaded host, and it adds a step for one method |
| Let the page acknowledge receipt before the handler runs     | Separates delivery from work                                        | A blocked main thread cannot acknowledge either; it does not cover the measured case          |

## Decision

- `src/engine/agent-bridge.ts` names the set `WORK_WAITING_METHODS` — `run_query`, `run_console_query`, `open_page`, `reload_page` — and gives it `WORK_TIMEOUT_MS` (10 s). `DEFAULT_TIMEOUT_MS` stays 2000 ms for every other method, including every filter and table control.
- `src/engine/agent-bridge.unit.test.ts` proves the split both ways: `set_filter` and `list_filters` still schedule 2000 ms and fail on an unresponsive page at that deadline; `open_page` schedules 10,000 ms and its one timeout fires there, naming the budget in the message.
- The e2e proof is the same 20 first-attempt repeats of `test/e2e-browser/mcp-page-control.spec.ts` (`--repeat-each=20 --retries=0 --workers=2`), recorded before and after.

## Consequences

- A page-control call made while the page navigates to a heavy route answers instead of timing out; it is still bounded by the work budget, and a page that never answers fails at 10 s with the same structured error.
- A page that is gone still fails immediately (`no-open-page`), and an unresponsive page still fails an interaction at 2000 ms.
- An agent that calls `open_page` waits for the commit it asked for, not for the destination's queries: the wait is bounded by the navigation, which the measurements above put at 1.9–2.7 s cold and under 1 s warm.

## Amendment 2026-12-29 — one deadline, because every answer waits on the page's main thread

### Context

This decision kept 2000 ms for "a method that asks the page nothing" and named `set_filter` as the example, on the assumption that a synchronous handler answers at interaction speed. The measurement says otherwise. `src/web/src/features/agent/page-control-handlers.ts` runs `setFilter`, `clearFilter`, `resetFilters` and `listFilters` synchronously, and a synchronous handler still has to be dequeued by the page's main thread before it can run — the same thread that renders the twelve chart queries the previous filter change started (`test/e2e-browser/crossfilter-scale.spec.ts` measured a median query of ~1.1 s per chart at load 7.6–16.7).

Measured 2026-12-29 with a scratch spec that busies the page's main thread for 2.5 s from its own task queue — the state a filter change leaves behind — and sends `set_filter` over the dev MCP bridge while it is busy. The page records the moment it dequeues each request, so the two clocks are the same machine's:

| Deadline in the bridge | Handler reached the page at | Bridge result                                               |
| ---------------------- | --------------------------- | ----------------------------------------------------------- |
| 2000 ms                | 2447 ms, 2454 ms            | failed at 2015 ms, 2013 ms: "did not answer within 2000 ms" |
| 10 000 ms              | 2448 ms, 2453 ms            | answered at 2741 ms, 2678 ms; the filter applied            |

The handler had not started when the interaction deadline fired — it started 447 and 454 ms after it — and the same call did its work and answered once the deadline allowed the page to reach it. Twenty first attempts of `test/e2e-browser/mcp-page-control.spec.ts` on the tree that carried the navigation fix show the same shape without the injection: 15 passed and 25 failed, 23 of them filter controls, at a host load under 3 where pages served in well under a second.

### Decision

- `src/engine/agent-bridge.ts` has one deadline: `PAGE_CONTROL_TIMEOUT_MS` (10 s) for every page-control method; `WORK_WAITING_METHODS` and `DEFAULT_TIMEOUT_MS` are deleted. The `timeoutMs` option still overrides it.
- The option this ADR rejected — "raise `DEFAULT_TIMEOUT_MS` to 10 s for every method" — is the accepted one now, because its stated cost did not apply: the shorter deadline never distinguished a class of method, it only cut off a page that had not dequeued the call yet. A page that is gone fails immediately with `no-open-page` (`rejectClient` in `src/engine/agent-bridge.ts`), so the only state 10 s bounds is a connected page whose main thread is frozen.
- `src/engine/agent-bridge.unit.test.ts` asserts one 10,000 ms deadline for `set_filter`, `run_query`, `run_console_query`, `open_page`, `reload_page` and any unknown method, that a page that never answers still fails at 10,000 ms with the budget in the message, and that an explicit `timeoutMs` still wins.
- The e2e proof is `test/e2e-browser/mcp-page-control.spec.ts` at 20 first attempts before and after; the numbers are recorded in `maintainer/slices/SL-121-flaky-browser-specs.md`.

### Consequences

- A filter call made while the page renders the previous one answers instead of failing; an agent waits up to 10 s for a page that is frozen instead of 2 s, the bound `run_query` and `open_page` already had.
- A page-control method added later inherits the deadline without a per-method decision: the rule is "the page's main thread answers, so the page's work budget applies", not a list to keep in step with the handlers.
