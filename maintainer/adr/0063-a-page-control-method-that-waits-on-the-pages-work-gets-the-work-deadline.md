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
