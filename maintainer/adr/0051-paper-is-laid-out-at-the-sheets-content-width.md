# ADR-0051 — Paper is laid out at the sheet's content width before the browser copies it

Status: accepted
Date: 2026-12-20

## Context

A chart is a canvas. Chromium copies the sheet at paper width, but the page around the canvas is still laid out at the window's width when `beforeprint` runs: measured on the example project at a 1440 px window, the content column was 1104 px, a chart host 1070 px, and the printed card 645 px wide. The canvas is not scaled by the copy, so it printed clipped at the card's edge — a weekly chart lost its last weeks, and a donut printed half a card to the right. The `matchMedia("print")` change that a chart listens on fires after `beforeprint` and after the sheet is copied, so a resize there reaches the screen, never the sheet.

Two things follow. The chart has to be drawn at its paper width before the sheet is copied, which means the page has to be at paper width then too, which means the width must be known without asking the print pipeline. And since a repaint after the copy is impossible, the light token set has to arrive the same way ADR-0050's `beforeprint` path already delivered the layout: synchronously, inside the listener.

This ADR supersedes ADR-0050's browser-initiated-print theme (its decision bullet, the option it chose and the consequences that follow from it) and adds the paper width. Its layout and scope decisions stand.

## Decision

- `src/web/src/styles.css` declares the sheet once: `@page { size: 8.5in 11in; margin: 14mm 12mm }`, and `--paper-content-width: calc(8.5in - 24mm)` beside it. `[data-page]` is that width on paper and, under `html[data-printing]`, on screen too; the contents rail — a flex sibling of the article — leaves the row while printing, as it does on paper. A chart therefore measures the width the sheet will use.
- `src/web/src/features/chrome/print-mode.tsx` sets the print state and announces the committed layout (`PRINT_LAYOUT_EVENT`) in both entries before the sheet can be copied: `beforeprint` through `flushSync`, and the Print control's `printPage` after its commit and before `window.print()`. Every chart resizing on that event paints synchronously, which is the only window the copy gives it.
- Both entries put the light token set on the root and set `color-scheme: light` there. A dark reader prints dark ink on a white sheet, and the charts are re-initialised into the light palette by the same event. `color-scheme` is not cosmetic: the browser paints its own canvas with it, and a dark scheme prints a near-black margin around the sheet that `print-color-adjust: exact` cannot take back.
- The drawn surface is not scaled by CSS and the renderer is not switched to SVG. A canvas scaled down on paper shrinks its labels with it and leaves the card's height half empty; ADR-0050's measured reason to avoid an early re-theme — a re-init inside `beforeprint` prints blank — no longer holds, because the re-init and the resize happen in the same synchronous event, before the copy.

## Options considered

| Option                                                                                 | Pro                                                                   | Con                                                                                              |
| -------------------------------------------------------------------------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Scale the canvas into the card with print CSS (`width: 100%`, `height: auto`)          | No width to know, any paper size                                      | Labels shrink with the bitmap, the card keeps its screen height and prints half empty            |
| Render charts as SVG on paper                                                          | `viewBox` scales crisply                                              | A second renderer to ship and theme, and a re-render after the copy is still too late            |
| **Lay the page out at the sheet's content width before the copy; resize charts there** | Crisp chart at its printed size, one width for the page and the chart | The sheet is Letter; a narrower paper than the declared one overrides `@page` and clips the card |

## Consequences

- `page.pdf()`, `playwright pdf` and a browser's own **Save as PDF** print the sheet a reader gets: the report's two tab charts and the dashboard's charts keep their full x domain and their place in the card. Measured on the example project after the change: a chart host of 645 px on paper, the donut's centre within 1 px of its card's.
- The sheet is Letter with 14 mm by 12 mm margins, and `docs/pages/pages/print-and-pdf.md` says so. A reader who selects a narrower paper overrides `@page`, and the page's fixed content width no longer fits.
- The print state briefly reflows the page to the sheet's width on screen; the dialog covers it, and `afterprint` restores the reader's layout.
- A chart still needs `useChartTokens` and the `[data-echarts-ready]` mark to take part in the Print control's wait; the width and the theme reach it through the same event, with nothing per widget.
