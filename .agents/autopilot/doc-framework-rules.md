Standing rule for session orientation and doc hygiene:

- Start each session by running `python3 -I .agents/skills/slice-session/scripts/slice_orient.py .` once for orientation JSON (instead of reading the whole backlog; use `--adr-index --query <term>` to scan prior ADRs).
- Before committing doc, ADR, arc42, or slice PRD changes, run `python3 -I .agents/skills/find-doc-drift/scripts/find_doc_drift.py . --min-severity error` and fix every reported error.
