---
title: Page break
icon: file
sidebar_position: 411
keywords: [print, pdf, page break, pagination, sheet, PageBreak]
---

# Page break

`<PageBreak>` starts the next block on a new sheet. On screen it draws nothing and takes no line: `break-after: page` is a paged-media property, so the page in the browser looks the same with or without it. In a printed copy or a PDF, everything after the widget begins on the next page.

A heading already keeps to the block under it, and a card, chart or table row never splits across two sheets. Use a page break for a boundary you choose: a new section, an appendix, a summary sheet.

## Example

The paragraph after the widget starts on the next page.

```mdx echo
The page's first part ends here.

<PageBreak />

The summary opens the next sheet.
```

## Props

`<PageBreak>` takes no props.
