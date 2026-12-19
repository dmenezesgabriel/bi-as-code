# SL-091 — A page prints or exports to PDF with page breaks and no interactive chrome

Milestone: Phase 16 — Platform · State: in-progress · Depends on: — · Closes: —

## Outcome

A reader prints any page — from the chrome's Print control or the browser's own print command — and gets the page's data on paper: no sidebar, header, table of contents, floating toggle or filter inputs, no pagination or sort controls, no scroll box cut off mid-table, cards and charts that do not split across a page break, plus `<PageBreak>` and `<PrintGroup>` for the breaks and the sections a page author decides.

## Demo

1. Cold start: `pnpm build:cli && bin/biac build` then `bin/biac preview`, open `http://localhost:4173/printable-report/`.
2. Set the region filter to `West`; the filter bar shows its chips.
3. Click **Print** in the header. The print preview shows the page title and prose, a `Filters — Region: West` line, the full 300-row table (no pager, no columns menu), both tabs unfurled under their titles, charts in the light theme, a page break between the two sections, and no `PrintGroup hide` block.
4. Save as PDF. `pdfinfo` reports at least 2 pages; `pdftotext` contains the last table row's order id and both tab titles.
5. Press Ctrl+P instead: the same chrome removal and expanded table, charts drawn with the reader's current theme, no page-break controls lost.
6. Repeat in dark mode: the Print control still produces a light PDF; Ctrl+P prints the dark page with its own colours.

## Who else implements this

| Repo      | Has it                                        | Entry points                                                                                                                                                                                                                                                                                                                                            | Approach in one line                                                                                                                                                                                                                                                                                                                                               |
| --------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| evidence  | PARTIAL — controls shipped, print mode dead   | `core/src/user-components/tags/print_group/PrintGroup.svelte`, `core/src/user-components/tags/page_break/PageBreak.svelte`, `core/src/user-components/common/ComponentWrapper.svelte`, `core/src/print-mode.context.ts`, `core/src/theme/pdf-theme.ts`, `cli/src/routes/+layout.svelte`                                                                 | `window.print()` menu item; `@media print` un-clamps the viewport and hides the sidebar; `print:hidden` on chrome; `<PageBreak>` = `break-after-page`, `<PrintGroup hide>` = `print:hidden`, per-component `print_break` = `break-inside-avoid`; a PDF theme forces white. The print-mode context is never set — its tab unfurl and full-table branches never run. |
| framework | PARTIAL                                       | `src/style/layout.css`                                                                                                                                                                                                                                                                                                                                  | Two print rules: hide the sidebar and footer, reset the content padding.                                                                                                                                                                                                                                                                                           |
| mosaic    | ABSENT in the product                         | `dev/styles.css`                                                                                                                                                                                                                                                                                                                                        | One rule hides a header in the dev gallery; shipped dashboards carry no print CSS.                                                                                                                                                                                                                                                                                 |
| streamlit | PARTIAL — the most complete working behaviour | `frontend/lib/src/theme/globalStyles.ts`, `frontend/app/src/styled-components.ts`, `frontend/app/src/components/{Sidebar,Header,MainMenu,Navigation}/styled-components.ts`, `frontend/lib/src/components/core/Block/styled-components.ts`, `frontend/lib/src/components/elements/{PageLink,Particles}/styled-components.ts`, `frontend/app/src/App.tsx` | `print-color-adjust: exact`, the Safari blank-page `height: 100%` fix, un-clamp (`position: static`, `overflow: visible`, `height: auto`), hide header controls but keep the logo, hide the nav and main menu, drop shadows, host `PRINT_APP` message → `window.print()`. No page-break controls.                                                                  |

**Count:** 4 of 4 do something, 2 (evidence, streamlit) with shipping behaviour, and 1 (evidence) exposes page-break controls. A BI page that cannot be printed is a product gap, so the slice builds the whole stack: chrome removal, break control, data expansion, and a print control.

## Implementation inventory

### evidence

| Concern                     | Files                                                                                                                                                                                     |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Page-break / hide tags      | `core/src/user-components/tags/page_break/{PageBreak.svelte,schema.ts,user-component.ts}`, `core/src/user-components/tags/print_group/{PrintGroup.svelte,schema.ts,user-component.ts}`    |
| Per-component break control | `core/src/user-components/common/ComponentWrapper.svelte` (`print_break`, `data-pdf-hidden`), `core/src/user-components/tags/{stack,tab,tabs}/schema.ts`                                  |
| Print state (dead path)     | `core/src/print-mode.context.ts`, `core/src/user-components/tags/{tabs/Tabs.svelte,table/Table.svelte,echarts/ECharts.svelte,html/Html.svelte,repeat/Repeat.svelte,sparkline/*.svelte}`   |
| Chart print behaviour       | `core/src/user-components/tags/echarts/echarts.action.ts` (`printing` option: fonts + stable frames before ready), `core/src/user-components/tags/custom_echart/sandbox/runtime-entry.ts` |
| Paper theme                 | `core/src/theme/pdf-theme.ts` (`createPDFTheme`, `forceLightBackground`), `core/src/theme/theme-css-helper.ts` (`lightModeOnly`)                                                          |
| UI entry point              | `cli/src/routes/+layout.svelte` (`window.print()` menu item, `@media print` clamp release, `print:hidden` header and sidebar)                                                             |
| Docs                        | `docs/components/page_break.mdx`, `docs/components/print_group.mdx`                                                                                                                       |

### streamlit

| Concern                  | Files                                                                                                                                                                                             |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Global print rules       | `frontend/lib/src/theme/globalStyles.ts` (`print-color-adjust: exact`, Safari `height: 100%`)                                                                                                     |
| Un-clamp                 | `frontend/app/src/styled-components.ts` (`position: static`, `overflow: visible`, `height: 100%`), `frontend/lib/src/components/core/Block/styled-components.ts` (`overflow: visible`)            |
| Chrome removal           | `frontend/app/src/components/Sidebar/styled-components.ts`, `Header/styled-components.ts` (hide all descendants but the logo), `MainMenu/styled-components.ts`, `Navigation/styled-components.ts` |
| Widget print adjustments | `frontend/lib/src/components/elements/PageLink/styled-components.ts`, `Particles/styled-components.ts`                                                                                            |
| Trigger                  | `frontend/app/src/App.tsx` (`printApp`), `frontend/lib/src/hostComm/HostCommunicationManager.tsx` (`PRINT_APP`)                                                                                   |

### Where they disagree

| Axis         | evidence                             | streamlit                       | framework                | Our decision                                                                |
| ------------ | ------------------------------------ | ------------------------------- | ------------------------ | --------------------------------------------------------------------------- |
| Paper colour | forces white (`createPDFTheme`)      | keeps the reader's colours      | undecided                | light paper copy from the Print control; Ctrl+P keeps the reader's theme    |
| Chrome       | hides sidebar, drops the header menu | hides nav/menu, keeps the logo  | hides sidebar and footer | hide all app chrome; the page's own h1 identifies it                        |
| Table rows   | all rows intended, never reached     | as rendered                     | as rendered              | all rows on print                                                           |
| Page breaks  | first-class tags                     | none                            | none                     | build both tags                                                             |
| Trigger      | menu item → `window.print()`         | host message → `window.print()` | none                     | header control that prepares, waits and prints; `beforeprint` also prepares |

## Trade-offs and what we adopt

| Axis                  | Options seen (repo → approach)                                  | Trade-off                                                                                                       | Our choice, and why                                                                                                                                                                    |
| --------------------- | --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Trigger               | evidence/streamlit → `window.print()` with no preparation       | one code path, but nothing can be expanded or re-themed first                                                   | a Print control that sets print state, waits for fonts and chart readiness, then prints; `beforeprint` sets the same state synchronously so the browser's own print still expands data |
| Paper theme           | evidence → white; streamlit → reader's theme                    | white costs a chart re-render (and a canvas cannot repaint in time for `beforeprint`); reader's theme costs ink | prepared print = light tokens + light chart theme; unprepared Ctrl+P keeps the reader's theme so its canvas stays legible                                                              |
| Table content         | evidence → all rows; streamlit → rendered page                  | all rows builds the whole result in the DOM at print time                                                       | all rows in the print state; the footer becomes one row count                                                                                                                          |
| Tabs                  | evidence → unfurl under titles; streamlit → selected panel only | unfurling repeats the panel container and needs every chart host to paint                                       | unfurl under the tab's title                                                                                                                                                           |
| Disclosures           | none handles it                                                 | —                                                                                                               | open closed `<Details>`/`<Accordion>` panels while printing                                                                                                                            |
| Break control         | evidence → two tags + per-component prop; others none           | tags add surface area                                                                                           | two tags, no per-component prop: `break-inside: avoid` covers every top-level block                                                                                                    |
| Filter scope on paper | evidence → chips in the bar; streamlit → rendered controls      | controls on paper are interactive chrome                                                                        | a plain `Filters — Region: West` line; no inputs, no reset                                                                                                                             |

## Gap analysis — what we already have vs the references

| Concern                 | Ours today (file)                                        | Best reference (file)                                     | Gap                                                                 |
| ----------------------- | -------------------------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------- |
| Print stylesheet        | `src/web/src/styles.css` — no `@media print`             | `frontend/lib/src/theme/globalStyles.ts`                  | absent                                                              |
| Chrome removal on paper | `src/web/src/App.tsx`, `features/chrome/nav-toc.tsx`     | `frontend/app/src/components/Header/styled-components.ts` | absent — the fixed sidebar and sticky header print over the content |
| Print state             | none                                                     | `core/src/print-mode.context.ts`                          | absent (the reference's is never set)                               |
| Table rows on paper     | `features/widgets/table/data-table.tsx` (one page)       | `core/src/user-components/tags/table/Table.svelte`        | absent — a 300-row table prints 10 rows with no pager               |
| Tabs / disclosures      | `features/widgets/markdown/{tabs,details,accordion}.tsx` | `core/src/user-components/tags/tabs/Tabs.svelte`          | absent — hidden panels stay hidden on paper                         |
| Filter scope on paper   | `features/widgets/inputs/filter-bar.tsx`                 | evidence filter chips                                     | absent — controls print, applied values do not                      |
| Chart theme on paper    | `features/widgets/charts/use-chart-tokens.ts`            | `core/src/theme/pdf-theme.ts`                             | absent — dark ink on paper                                          |
| Page-break / hide tags  | none                                                     | `core/src/user-components/tags/{page_break,print_group}`  | absent                                                              |
| Docs                    | `docs/pages/` has no print page                          | `docs/components/{page_break,print_group}.mdx`            | absent                                                              |

No ledger row claims any of this shipped, so nothing survives to re-check.

## Deviations

- No per-component `print_break` prop (evidence's `ComponentWrapper`): every top-level block already avoids a break inside, so the prop would add surface without a new outcome.
- No `data-pdf-hidden` attribute (evidence): `<PrintGroup hide>` covers the author-facing need.
- No print-mode context on the server or in the editor preview: printing is a browser capability of the SPA and of the built site.

## Open decisions

Settled by measurement in the slice's spike, recorded in ADR-0050:

| Question                                                         | Measurement                                                                                                     |
| ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Does a React update inside `beforeprint` reach the printed page? | a node inserted synchronously in `beforeprint` lands in `page.pdf()`; a `requestAnimationFrame` update does not |
| Can a chart repaint for a browser-initiated print?               | canvas painted synchronously prints; painted in rAF or a task after `beforeprint` prints blank                  |
| Does a print-revealed container give a hidden chart host a box?  | `emulateMedia({media:"print"})` fires ResizeObserver with the printed box (0×0 → 200×40)                        |

## Surface

| Layer  | Files                                                                                                                                                                                                                                                                                                                                  |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| engine | none                                                                                                                                                                                                                                                                                                                                   |
| client | `src/web/src/features/chrome/print-mode.tsx`, `print-ready.ts`, `print-button.tsx`, `src/web/src/App.tsx`, `src/web/src/features/widgets/charts/use-chart-tokens.ts`                                                                                                                                                                   |
| ui     | `src/web/src/styles.css`, `src/web/src/features/widgets/table/data-table.tsx`, `features/widgets/markdown/{tabs,details,accordion}.tsx`, `features/widgets/inputs/filter-bar.tsx`, `features/widgets/markdown/{page-break,print-group}.tsx`, `features/pages/markdown-page.tsx`, `components/icons.tsx`, `features/chrome/nav-toc.tsx` |
| docs   | `docs/pages/pages/print-and-pdf.md`, `docs/pages/layout/{page-break,print-group}.md`, `src/web/src/features/pages/print-and-pdf.mdx`, `src/web/src/features/widgets/markdown/{page-break,print-group}.mdx`, `pages/printable-report.md`                                                                                                |
| tests  | colocated `*.unit.test.tsx` and `*.stories.tsx`, `test/e2e-browser/print.spec.ts`, `test/e2e-browser/docs-pages.ts`                                                                                                                                                                                                                    |

## Tasks

- [ ] T1 — Measure the print pipeline in the real app (prepared vs `beforeprint`, table expansion, tab unfurl, chart theme, `page.pdf()` text and ink) and write ADR-0050.
- [ ] T2 — Print stylesheet: hide chrome, un-clamp the page, break rules, exact colours, page margins, no motion.
- [ ] T3 — Print state and the header's Print control: `beforeprint`/`afterprint`, a bounded readiness wait for fonts and charts, restore after printing.
- [ ] T4 — A table prints every row, and its footer reduces to the row count.
- [ ] T5 — Tabs unfurl under their titles; closed `<Details>` and `<Accordion>` panels open while printing.
- [ ] T6 — The filter bar prints the applied scope as one line of text and no inputs.
- [ ] T7 — Charts read the light theme for the paper copy.
- [ ] T8 — `<PageBreak>` and `<PrintGroup hide>` widgets, their stories and docs pages.
- [ ] T9 — The Print and PDF docs page, the demo page, the gate and the demo run.

## Out of scope

- Generating a PDF file server-side, or a download button: the browser's Save as PDF is the export.
- Per-page print front-matter options: a page's print behaviour is the app's, not a setting.
- Re-theming charts for a browser-initiated print: measured impossible without a paint after `beforeprint` (ADR-0050).
- Printing from the editor preview pane.
