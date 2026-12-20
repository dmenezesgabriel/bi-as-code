---
title: Print and PDF
icon: file-text
sidebar_position: 107
keywords: [print, pdf, paper, page break, print group, export, light theme]
---

# Print and PDF

A biac page prints like a report. The header carries a **Print** control; the browser's own print command (`Ctrl+P`, `Cmd+P`, or the menu) works too. Either way the sheet carries the page's data and none of its chrome, and the browser's **Save as PDF** is how you export it — no biac command writes a PDF file.

## What prints

| On the page                              | On the sheet                                              |
| ---------------------------------------- | --------------------------------------------------------- |
| Sidebar, header, table of contents       | Gone; the page's own heading names it                     |
| Filter inputs, `Reset all`               | One line naming the applied filters and chart selections  |
| A table's pager, columns menu, download  | Every row, with the row count under it                    |
| A tab row                                | Every panel, under its own title                          |
| A collapsed `<Details>` or `<Accordion>` | Open                                                      |
| A card, chart, table row, heading        | Never split across two sheets; a table repeats its header |
| A `<PageBreak>`                          | The next block starts a new sheet                         |

A heading never ends a sheet alone, and a paragraph keeps at least two lines together at a page boundary.

## Print, or the browser's print command

The **Print** control prepares the page before the dialog opens: it switches to the light theme, expands every row and panel, and waits for every chart to finish drawing. Use it when the page carries charts — that is the copy whose charts are drawn for paper.

The browser's own print command does the same work in the moment the browser gives it — chrome out, every row, every panel, every chart in the light palette — but it cannot wait. A chart still drawing when the command arrives prints as its frame; the **Print** control waits for every chart, so it prints the finished page. The rest is the same sheet either way: the filter inputs become the scope line on this path too, because that line is part of the page's layout.

## Page breaks

`<PageBreak>` starts the next block on a new sheet, and `<PrintGroup>` keeps its children on one sheet. `hide` on a `<PrintGroup>` leaves the group off paper while the page keeps it on screen — the way to leave an interactive-only panel out of a PDF.

## The theme on paper

Both entries print the light set, whatever theme the reader uses: dark ink on a white sheet, with the chart palette's measured colours. A chart paints its own ink and a printer may drop backgrounds, so the reader's mode cannot decide what a sheet looks like.

## The sheet

A sheet is **Letter**, 8.5 by 11 inches, with 14 mm at the top and bottom and 12 mm at the sides. The page's content is laid out at the sheet's width before the sheet is copied, so a chart is drawn at the size it prints rather than scaled down afterwards. Printing on a narrower paper overrides that size and cuts the page's right edge, so leave the paper size at the default when a page carries charts.

## Try it

The example project's `pages/printable-report.md` is built for this: it carries a filter bar, a table of over a hundred rows, two tabs, a chart with its note and a page break. Run `bin/biac build`, open the built page, and print it.
