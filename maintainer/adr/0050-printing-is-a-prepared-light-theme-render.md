# ADR-0050 — Printing is a prepared light-theme render, and a canvas keeps what it drew

Status: accepted — browser-initiated-print theme and the paper width superseded by [ADR-0051](0051-paper-is-laid-out-at-the-sheets-content-width.md)
Date: 2026-12-19

## Context

A biac page is an SPA: the sidebar is fixed over the content, the header is sticky, the filter bar docks, tables page at ten rows, tabs keep one panel visible and disclosures unmount when closed. Printing that tree as it stands put the fixed sidebar over the content, cut every scroll box at the viewport, and printed ten of a result's rows with the pager that reached the others left off the sheet.

Two facts about the browser's print pipeline bound the design, both measured in Chromium 2026-12-19:

| Probe                                                                        | Result                                                                                 |
| ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| A node inserted synchronously in a `beforeprint` listener, then `page.pdf()` | appears in the PDF                                                                     |
| The same node inserted in `requestAnimationFrame` or `setTimeout(0)`         | does not appear                                                                        |
| A canvas painted synchronously in `beforeprint`                              | prints (10 458 dark pixels at 40 dpi)                                                  |
| A canvas painted in `requestAnimationFrame` or `setTimeout(0)`               | prints blank (0 dark pixels)                                                           |
| `page.emulateMedia({media: "print"})`                                        | print CSS applies, `matchMedia("print")` flips, ResizeObserver reports the printed box |

So a DOM change made synchronously inside `beforeprint` reaches the sheet, and anything that paints after it — a chart re-initialised on a new theme, a canvas resized for the page box — does not. A chart's ink is whatever its last screen paint left on the canvas.

Two policies are possible, and neither reaches a chart repaint through a browser-initiated print: force white paper and accept that a canvas keeps its screen ink, or keep the reader's theme and print a dark page with `print-color-adjust: exact`.

The dark theme's foreground is `#f5f5f4` (`src/web/src/styles.css`) and a chart canvas paints no background, so a dark-theme page printed on white paper carries near-white axis labels: unreadable, and not fixable in CSS because the ink lives in the canvas.

## Decision

Printing has two entries over one state, and the paper theme is only the prepared one.

- `src/web/src/features/chrome/print-mode.tsx` owns a `printing` flag (layout), a `paper` flag (colour) and `preparing` (a control's progress face). `PrintModeProvider` wraps the shell.
- **Print control** (`features/chrome/print-button.tsx`): sets `printing` and `paper`, waits for `document.fonts.ready` and for every chart host to carry its ready mark (`features/chrome/print-ready.ts`, bounded at 5 s), calls `window.print()`, then releases. `paper` puts `data-print-paper` on the root, which the light token block answers to (`html[data-print-paper]` is an element plus an attribute, so it outranks `.dark`), and `useChartTokens` reads the light set, which re-initialises every chart before the dialog opens.
- **Browser-initiated print**: the `beforeprint` listener sets `printing` through `flushSync`, so the layout half — every table row, every tab panel, every closed disclosure, the filter scope line — is on screen before the listener returns. It does not set `paper`: a chart re-initialised there would print blank, so a browser-initiated print keeps the reader's theme and its ink.
- `src/web/src/styles.css` carries the unlayered `@media print` block: `[data-chrome]` and `[data-filter-bar]` display none, the content column loses its sidebar offset and viewport-tall minimum, card mode loses its tint, shadows and motion go, `print-color-adjust: exact`, a block never breaks inside, a heading never ends a sheet, a table header repeats, and `@page` margins are 14 mm by 12 mm.
- Widgets answer one question, `usePrinting()`: `<DataTable>` renders every row and reduces its footer to a row count; `<Tabs>` unfurls every panel under its title; `<Details>` and `<Accordion>` open; the `<FilterBar>` renders `<PrintScope>` (hidden on screen, printed as one line). `<PageBreak>` sets `break-after: page`; `<PrintGroup>` keeps its children on one sheet and `hide` adds `print:hidden`.

No component carries a per-component break prop: every top-level block already avoids a break inside, so the prop would add interface without an outcome.

## Options considered

| Option                                                                                                 | Pro                                                             | Con                                                                                    |
| ------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Print what is on screen, CSS only                                                                      | Nothing to synchronise                                          | Ten-row tables, one tab panel, hidden disclosures, fixed sidebar over the content      |
| Prepared state from the control only                                                                   | Deterministic, and the charts are drawn for paper               | Ctrl+P would print chrome removed but data still paged                                 |
| `beforeprint` with `flushSync`, no preparation step                                                    | One path for both entries                                       | A chart re-themed inside it prints blank (measured)                                    |
| Force the light theme in print CSS for every path                                                      | A white PDF from any trigger                                    | Dark-mode Ctrl+P prints near-white chart ink on white paper                            |
| Chart canvas paints its own background so dark ink stays legible                                       | Any path prints readable charts                                 | A visible rectangle on screen wherever the chart's surface token differs from the page |
| **Prepared control for the light paper copy; `beforeprint` expands data and keeps the reader's theme** | Every path prints its data; the paper copy is legible and light | Two theme outcomes, documented; a chart's theme follows the trigger                    |

## Consequences

- A reader who prints from the browser's menu gets the data and no chrome; a reader who wants a paper-ready PDF uses the control. `docs/pages/pages/print-and-pdf.md` states both.
- A chart added later inherits both paths by using `useChartTokens` and the `[data-echarts-ready]` mark; nothing per-widget is needed for the theme.
- A widget that hides content behind state must answer `usePrinting()`, or it silently prints one slice.
- The readiness wait is bounded at 5 s and counts only chart hosts the page shows: a panel the print state reveals is shown on screen while preparing, so it is counted; a chart that never settles delays the dialog, then prints the page anyway.
- A browser-initiated print of a panel the reader never opened prints its frame with no series: the chart's first paint lands after the browser asked to print, which no CSS or state can wait out. The Print control covers this case, and the reference page states it.
- `print-color-adjust: exact` is what makes a reader's dark theme printable at all; without it the browser would drop the background and print light ink on white.
- The paper copy is a screen-state render, not a separate document: anything the page can render on screen can print, and an export to PDF is the browser's Save as PDF.
