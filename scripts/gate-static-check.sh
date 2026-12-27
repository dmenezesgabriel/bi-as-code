#!/usr/bin/env bash
# One slot of scripts/gate.sh's static-check pool: run the script(s) named by
# $1 sequentially, logging each step, printing pass lines on stdout and any
# failure block on stderr. A two-name group serializes the fallow checks on
# their shared .fallow cache.
set -euo pipefail

group=$1
logdir=$2
for name in $group; do
  log="$logdir/${name//:/_}.log"
  start=$SECONDS
  check_rc=0
  pnpm -s "$name" >"$log" 2>&1 || check_rc=$?
  if [ "$check_rc" -eq 0 ]; then
    echo "gate: ${name} passed ($((SECONDS - start))s)"
    continue
  fi
  printf "gate: %s FAILED (exit %d):\n%s\n" "$name" "$check_rc" "$(<"$log")" >&2
  exit "$check_rc"
done
