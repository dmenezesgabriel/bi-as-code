# SL-071 — The table download is documented where it exists, and its two documented behaviours are asserted

Milestone: Phase 10 — Table extras · State: open · Depends on: SL-070 · Closes: GAP-101, GAP-102

## Outcome

A reader of the `display` fence's reference page and of the Table Storybook catalog learns that the result table carries the same `Download CSV` button a `<Table>` has, and the two download behaviours the Table page states — a filter-narrowed table downloads only the rows it shows, and a table with no rows shows no button — are asserted by stories that fail when they break.

## Demo

Run by whoever ships the slice; T1 alone does not close it.

1. `bin/biac dev docs`, open `/sql/sql-tables-and-fences`, read the `display` row of the flags table and `### Display`: both name the `Download CSV` button and link to the Table page's Download section.
2. On the same page, under `### Display`, click `Download CSV` under the `by_sex` result table: `by_sex.csv` opens with the two rows on screen.
3. Storybook on port 6175 (`pnpm storybook`), `Widgets/Table` → `Filtered`: the download holds the one West row, not the North row the filter removed.
4. `Widgets/Table` → `Empty`: `0 rows`, no table, no `Download CSV` button.
5. `Widgets/DataTable` → `Empty` keeps its own assertion; `test/e2e-browser/storybook-stories.spec.ts` walks both new states with a clean console.
6. `pnpm gate` green; `bin/biac build` + `bin/biac preview` render the docs page's display tables with their buttons.

## Who else implements this

| Repo      | Has it | Entry points                                                                                                                                                                                                                                                                                                                                                        | Approach in one line                                                                                                                      |
| --------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| evidence  | FULL   | `research_repos/evidence/core/src/user-components/tags/table/TableDownloadButton.svelte`, `research_repos/evidence/core/src/user-components/tags/table/Table.svelte`, `research_repos/evidence/core/src/user-components/tags/download/Download.svelte`, `research_repos/evidence/docs/components/download.mdx`, `research_repos/evidence/docs/components/table.mdx` | A dedicated `download` tag has its own generated reference page; the table's own page never mentions the toolbar export button            |
| framework | ABSENT | `research_repos/framework/src/html.ts`                                                                                                                                                                                                                                                                                                                              | Only passes a `download` attribute through on an `<a>`; no table export and nothing to document                                           |
| mosaic    | ABSENT | `research_repos/mosaic/packages/vgplot/spec/README.md`                                                                                                                                                                                                                                                                                                              | Cross-filter layer only; no export capability                                                                                             |
| streamlit | FULL   | `research_repos/streamlit/lib/streamlit/elements/arrow.py`, `research_repos/streamlit/lib/streamlit/elements/widgets/button.py`, `research_repos/streamlit/frontend/lib/src/components/widgets/DataFrame/hooks/useDataExporter.ts`                                                                                                                                  | The table element's own docstring documents CSV download, the config switch that disables it, and the lazy-loading caveat that removes it |

**Count:** 2 of 4 implement this. The capability is worth documenting; the two that have it disagree on where — that disagreement is the decision below.

## Implementation inventory

### evidence

| Concern                        | Files                                                                                                                                                                                                                                                               |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Data model / schema            | `research_repos/evidence/core/src/user-components/tags/download/schema.ts` (attributes: `data`, `label`, `filename`, `variant`, `filters`)                                                                                                                          |
| Pipeline / execution           | `research_repos/evidence/core/src/user-components/tags/table/table-export.ts` (xlsx columns built from the on-screen header levels)                                                                                                                                 |
| Client / state                 | `research_repos/evidence/core/src/user-components/tags/download/DownloadModel.svelte.ts`                                                                                                                                                                            |
| UI entry point                 | `research_repos/evidence/core/src/user-components/tags/table/TableDownloadButton.svelte` (icon, `aria-label="Download data"`, spinner), `research_repos/evidence/core/src/user-components/tags/table/Table.svelte` (`footer` snippet, `{#if !printing && hasData}`) |
| Persistence of state           | none — the file goes to the browser's download path                                                                                                                                                                                                                 |
| Empty / error / loading states | `research_repos/evidence/core/src/user-components/tags/table/TableNoResults.svelte`; `loading` prop on the download button                                                                                                                                          |
| Accessibility specifics        | `aria-label="Download data"` plus a tooltip; button hidden when there is no data                                                                                                                                                                                    |
| Edge cases it handles          | Pivot headers flattened to one label per column in `table-export.ts`; export hidden in print and fullscreen output                                                                                                                                                  |
| Documentation surfaces         | `research_repos/evidence/docs/components/download.mdx` (generated, “DO NOT MODIFY DIRECTLY”), `research_repos/evidence/docs/components/table.mdx` (no download/export mention)                                                                                      |

### streamlit

| Concern                        | Files                                                                                                                                                        |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Data model / schema            | `research_repos/streamlit/lib/streamlit/elements/widgets/button.py` (`download_button` signature: `data`, `file_name`, `mime`, `disabled`, `icon`)           |
| Pipeline / execution           | `research_repos/streamlit/frontend/lib/src/components/widgets/DataFrame/hooks/useDataExporter.ts` (CSV delimiter/quote/BOM constants, `toCsvRow`)            |
| Client / state                 | `research_repos/streamlit/frontend/lib/src/components/widgets/DataFrame/hooks/useDataExporter.ts` (`useCallback` export handler)                             |
| UI entry point                 | `research_repos/streamlit/lib/streamlit/elements/widgets/button.py` (widget), `research_repos/streamlit/lib/streamlit/elements/arrow.py` (dataframe toolbar) |
| Persistence of state           | none                                                                                                                                                         |
| Empty / error / loading states | lazy-loading note: search, CSV download and selections are unsupported when rows load lazily (`arrow.py`)                                                    |
| Accessibility specifics        | `alt` accessible name on the dataframe element (`arrow.py`)                                                                                                  |
| Edge cases it handles          | `client.disableDataExport` turns CSV download and clipboard copy off; UTF-8 BOM for Excel compatibility (`useDataExporter.ts`)                               |
| Documentation surfaces         | the element docstring itself (`arrow.py`), the widget docstring (`button.py`); no docs tree in this checkout                                                 |

**Disagreement:** evidence documents export on a separate component page and leaves the table page silent, while streamlit documents export inside the table element's docs, with the caveat that disables it. Our Table page already owns the behaviour; the fence page must point at it rather than restate it.

## Trade-offs and what we adopt

| Axis                                      | Options seen (repo → approach)                                              | Trade-off                                                                                            | Our choice, and why                                                                                                             |
| ----------------------------------------- | --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Where the fence's button is documented    | evidence → separate generated page; streamlit → the element's own docs      | A second page duplicates the CSV semantics; silence leaves the fence's table unexplained             | One authoritative section (`docs/pages/components/table.md` → `### Download`, shipped) and a pointer sentence on the fence page |
| Restating the CSV shape on the fence page | streamlit → repeats the disabling caveat where it applies                   | Repetition drifts; a bare pointer is shorter                                                         | Pointer only: the fence page names the button and links to `/components/table#download`                                         |
| Button on an empty result                 | evidence → hidden (`hasData`); streamlit → toolbar export disabled          | Showing it produces an empty file                                                                    | Hidden — already the behaviour (`data-table.tsx` returns `TableEmpty` before the footer); now asserted                          |
| Level the no-rows assertion sits at       | GAP-102 → stories or “the e2e and `data-table.stories.tsx` `Empty` suffice” | `DataTable` is the primitive; the documented widget is `<Table>`, whose story set had no empty state | Add `Widgets/Table` → `Empty`; keep the primitive's story as is                                                                 |
| New example canvas on the fence pages     | ADR-0006 → sections follow `docs/`, one canvas per documented example       | A second canvas for the button adds a state the page does not show                                   | No new canvas: both fence pages add prose only, above the existing `DisplayOnly` canvas                                         |
| File format                               | evidence → xlsx; streamlit → CSV                                            | Ours is CSV already (SL-070)                                                                         | Unchanged; the docs say CSV                                                                                                     |

## Gap analysis — what we already have vs the references

| Concern                                                     | Ours today (file)                                      | Best reference (file)                                                      | Gap                                                                                                                |
| ----------------------------------------------------------- | ------------------------------------------------------ | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| The fence page names the display table's button             | `docs/pages/sql/sql-tables-and-fences.md`              | `research_repos/streamlit/lib/streamlit/elements/arrow.py`                 | absent — `grep -ci download` → 0 (GAP-101)                                                                         |
| Its Storybook page says the same, section for section       | `src/web/src/features/pages/sql-block.mdx`             | `research_repos/streamlit/lib/streamlit/elements/arrow.py`                 | absent — `grep -ci download` → 0 (GAP-101)                                                                         |
| The Table page documents the download                       | `docs/pages/components/table.md`, `table.mdx`          | `research_repos/streamlit/lib/streamlit/elements/arrow.py`                 | complete — 3 and 4 mentions (SL-070)                                                                               |
| Fence story proves the display table carries the button     | `src/web/src/features/pages/sql-block.stories.tsx`     | —                                                                          | partial — only `EchoAndDisplay` asserts it; `DisplayOnly` (the `### Display` canvas) does not                      |
| Table story proves a narrowed table downloads its rows      | `src/web/src/features/widgets/table/table.stories.tsx` | `research_repos/streamlit/frontend/.../useDataExporter.ts`                 | absent — `Filtered` asserts no download (GAP-102); e2e covers the real page at `table-widget.spec.ts`              |
| Table story proves no rows shows no button                  | `src/web/src/features/widgets/table/table.stories.tsx` | `research_repos/evidence/core/src/user-components/tags/table/Table.svelte` | absent at the widget level — `grep -c "export const Empty"` → 0; `data-table.stories.tsx` `Empty` has it (GAP-102) |
| The real docs page proves the display fence draws its table | `test/e2e-browser/docs-pages-section.spec.ts`          | —                                                                          | complete — the display fences are counted by header; the button follows the same component                         |

Ledger claims that survive: GAP-100 stays closed (the button exists and the e2e downloads real files). GAP-101 and GAP-102 are open and are this slice's work.

## Deviations

- No new e2e for the docs page. The `DisplayOnly` story is the component surface that proves the fence's table carries the button, and `docs-pages-section.spec.ts` already proves the real page's display fences draw the shared `Table`. Re-derived in the demo instead.
- No `Empty` canvas on `table.mdx`: the Table page documents no example for the no-rows sentence, so adding one there is a docs change outside this slice (owner: Phase 10 table extras).

## Open decisions

None. The doc-location disagreement between evidence and streamlit is settled in Trade-offs; no reference answers how much the fence page should restate, and the pointer sentence is the narrowest option that keeps one source of truth.

## Surface

| Layer  | Files                                                                                                      |
| ------ | ---------------------------------------------------------------------------------------------------------- |
| engine | —                                                                                                          |
| client | —                                                                                                          |
| ui     | — (no production change; the behaviour shipped in SL-070)                                                  |
| tests  | `src/web/src/features/widgets/table/table.stories.tsx`, `src/web/src/features/pages/sql-block.stories.tsx` |
| docs   | `docs/pages/sql/sql-tables-and-fences.md`, `src/web/src/features/pages/sql-block.mdx`                      |

## Tasks

- [x] T1 — `src/web/src/features/widgets/table/table.stories.tsx`: `Filtered` downloads only the narrowed row, and a new `Empty` story shows `0 rows` with no `Download CSV` button — closes GAP-102. Check: `pnpm storybook` on 6175 previews `widgets-table--filtered` and `widgets-table--empty`, then `pnpm gate`.
- [ ] T2 — GAP-101: the `display` row of the flags table and `### Display` on `docs/pages/sql/sql-tables-and-fences.md` name the button and link to `/components/table#download`; `src/web/src/features/pages/sql-block.mdx` says the same in its Echo-and-display paragraph and `### Display`, above the existing canvas; `DisplayOnly` asserts the button. Check: `bin/biac dev docs` at `/sql/sql-tables-and-fences`, Storybook `Pages/SqlBlockPre` → `DisplayOnly`, `pnpm gate`.

## Out of scope

- New download formats (xlsx), download options, and a `download` widget of our own — Phase 10 table extras.
- An empty-result example on the Table pages — Phase 10 table extras.
- Documentation of the download in the getting-started guide — not this capability.
