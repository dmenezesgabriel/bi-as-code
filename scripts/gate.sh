#!/usr/bin/env bash
# The full quality gate, fail-fast: cheap static checks first, so a lint
# error never waits behind (or burns host resources on) a 10-minute browser
# run. Every step stays quiet on a pass and prints its own failure output.
# `pnpm gate` runs this inside scripts/run-capped.sh, so the whole gate —
# and anything a step leaves behind — lives in one capped scope. Before
# each test tier that loads the host, scripts/wait-for-host.sh holds the
# gate back while the 1 min load exceeds the core count — unless the gate
# already runs under devjob (DEVJOB_UNIT is set), whose admission gate
# applies the same rule.
# BIAC_GATE_SKIP_BROWSER=1 leaves the browser tier out, for a CI job that
# runs it separately and sharded.
set -euo pipefail

step() {
  local name=$1
  shift
  local start=$SECONDS
  "$@"
  echo "gate: ${name} passed ($((SECONDS - start))s)"
}

# A tracked binary cannot be reviewed and an oversized tracked file is
# usually build output: refuse both before any other step spends time. The
# same check is a CI step, so a pull request cannot merge with either.
step "tracked files" node scripts/check-tracked-file-sizes.mjs

# `jscpd` runs .jscpd.json with --silent (see its script in package.json), which
# hides the clone listing. Silencing does not disable the step: the threshold
# reporter is registered whenever `threshold` is set, independently of
# `reporters` and of --silent, and fails the run with the measured percentage.
# `pnpm jscpd:report` runs the same config without --silent to print where the
# clones are. jscpd rejects unknown keys in its config, so this note lives here.
#
# All 9 static checks are read-only over the source tree, so running them in a
# bounded parallel pool (default 3; measured 2026-12-27: 21.9s -> 10.2s, 2.14x
# faster, 1.4 GiB peak) keeps every check and fails before vitest/browser if any
# fails. `fallow:dead-code` and `fallow:score` share `.fallow/*.bin` caches, so
# they run sequentially inside one pool slot to avoid concurrent cache writes.
run_static_checks() {
  local jobs="${BIAC_STATIC_JOBS:-3}"
  if ! [[ "$jobs" =~ ^[1-9][0-9]*$ ]]; then
    echo "gate: BIAC_STATIC_JOBS must be a positive integer, got: $jobs" >&2
    return 2
  fi
  local logdir rc=0
  logdir="$(mktemp -d "${TMPDIR:-/tmp}/biac-gate-static.XXXXXX")"
  trap 'rm -rf "${logdir:-}"' EXIT
  trap 'rm -rf "${logdir:-}"; exit 130' INT
  trap 'rm -rf "${logdir:-}"; exit 143' TERM
  printf '%s\n' typecheck lint lint:style format:check knip dep:cruise \
    jscpd "fallow:dead-code fallow:score" |
    xargs -P "$jobs" -I{} bash scripts/gate-static-check.sh {} "$logdir" || rc=$?
  rm -rf "$logdir"
  trap - EXIT INT TERM
  return "$rc"
}

run_static_checks

# The pinned DuckDB extension binaries are not tracked: vitest, cucumber and
# the browser tier all read them from `packages/duckdb-extensions`, so fetch
# and verify them first — a warm cache makes this a few milliseconds.
step "fetch duckdb extensions" node scripts/fetch-duckdb-extensions.mjs

# A devjob already waited for a slot and a quiet host before the gate started
# (devjob's own load gate, scripts/run-capped.sh's reasoning for dropping its
# caps). Waiting a second time spends the 90m runtime cap on a decision
# already made.
wait_for_host() {
  [[ -n "${DEVJOB_UNIT:-}" ]] && return 0
  scripts/wait-for-host.sh
}

wait_for_host
# The published tarball's budget runs before the full vitest run, not inside
# it: the file packs the CLI, and inside the full run a budget overrun surfaced
# only after every other test had finished. It needs no DuckDB extension
# binaries, so it does not wait for the fetch above. Its project is
# `package-manifest` in `vitest.config.ts`, which the full run below excludes.
step "package manifest budget" pnpm -s exec vitest run --project package-manifest
# One vitest process over every project but package-manifest shares a single
# capped worker pool, and it carries the coverage floor: a second run with
# --coverage would pay the whole suite again for numbers this one already has.
# The floor is `vitest.config.ts`'s `coverage.thresholds`, compared by vitest
# itself, so a drop exits non-zero here and the gate stops before the browser
# tier. `text-summary` prints the four numbers on a pass; `test:coverage` is
# the manual full-`text` run that names the file behind one.
step "vitest (unit, web-unit, integration, e2e)" pnpm -s exec vitest run --coverage --project '!package-manifest'
step cucumber pnpm -s test:cucumber
if [[ ${BIAC_GATE_SKIP_BROWSER:-} == 1 ]]; then
  exit 0
fi
wait_for_host
# The storybook sweep serves a stamped static build instead of the dev server
# (ADR-0006): the build is part of the gate's cost, and a stale bundle fails at
# serve time rather than sweeping old stories.
step "storybook:build" pnpm -s storybook:build
# One retry per failing test, as CI already does (playwright.config.ts retries 2): a gate that fails
# one test out of 466 after 36-54 minutes otherwise costs a full rerun. Measured 2026-11-09: 6 of 8
# failed gates lost 1-3 tests, a different test each time, and all 125 specs of those files passed
# alone. Playwright still lists a test that passed on retry as "flaky" in the run output.
# --max-failures=1 stops after the first test that fails its retry: over 7 days, 8 failed gates
# otherwise ran every remaining spec, 65 min median and 26.8 CPU-hours; other failures in the
# run are no longer listed.
step e2e-browser env BIAC_STORYBOOK_STATIC=1 pnpm -s test:e2e-browser --retries=1 --max-failures=1
