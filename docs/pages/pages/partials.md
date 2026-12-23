---
title: Partials
icon: layers
sidebar_position: 106
keywords:
  [
    partial,
    partials,
    include,
    fragment,
    reuse,
    share,
    common content,
    section,
    snippet,
    <Partial>,
  ]
---

# Partials

A section that more than one page needs lives in its own markdown file under the project's `partials/` folder. A page includes it with `<Partial file="/partials/<name>.md" />`, and the section appears where the tag stands — the same prose and the same widgets on every page that includes it, changed in one place.

The note at the top of this page is `partials/live-examples-note.md`, included by this page:

```mdx echo
<Partial file="/partials/live-examples-note.md" />
```

## A fragment in its own file

The file `partials/live-examples-note.md` holds one callout:

```text
<Callout type="info" title="Live examples">
Every example on these pages runs in the browser, against the sample data
shipped with the docs project.
</Callout>
```

A page includes it by naming the file, and the callout renders where the tag stands. Nothing else is needed: there is no import, no front-matter key and no registration.

```mdx echo
<Partial file="/partials/live-examples-note.md" />
```

## Where a fragment lives

`file` is a path from the project root. It starts with `/partials/` and names the markdown file as it sits on disk, extension included — `.md` or `.mdx`. A path is never resolved relative to the page that writes it, so moving a page never changes what it includes.

| Written                               | Result                                 |
| ------------------------------------- | -------------------------------------- |
| `file="/partials/note.md"`            | includes `partials/note.md`            |
| `file="/partials/sections/footer.md"` | includes `partials/sections/footer.md` |
| `file="/partials/note"`               | no — the extension is required         |
| `file="note.md"`                      | no — a path starts at `/partials/`     |
| `file="/partials/../pages/index.md"`  | no — a path cannot leave `partials/`   |

Partials are not pages: they have no route, they do not appear in the sidebar, and `biac build` ships no copy of `partials/`. A fragment's content reaches the browser inside the pages that include it.

## What a fragment may contain

A fragment is body content, compiled as part of the page that includes it, so everything a page body can do works there:

- prose, headings, lists and tables;
- widgets, with `data=` naming a fence or a `queries/` file;
- named ` ```sql ` fences — the fence belongs to the including page, so its name has to be unique on that page;
- `{$translations.key}` references, checked against the project's translations;
- `<If>` and `<Repeat>`, and tags marked `export=`;
- another `<Partial>`, which is included in turn.

Two things a fragment cannot carry:

- front matter. A partial carries body content only, and a fragment whose file starts with a `---` block fails the page naming the keys it declares.
- a ` ```mdx echo ` fence that is meant to render. A page's echo fence renders the partial it holds; a fragment's own echo fence shows its markup as code.

## Under `biac dev`

Saving a fragment re-compiles every open page that includes it and swaps it in place, without a reload — the same way an edit to a `queries/` file reaches the pages that read it. A page that failed because its fragment did not exist yet reloads when the file is created.

## Props

| Prop   | Type   | Required | What it does                                                                     |
| ------ | ------ | -------- | -------------------------------------------------------------------------------- |
| `file` | string | yes      | The fragment to include, as a path from the project root: `/partials/<name>.md`. |

A tag takes no children; it includes the whole file.

## Errors

A file that does not exist fails the page where the tag is written, naming the file looked for and the closest one that exists:

```text
Partial file partials/note.md not found for file="/partials/note.md" (did you mean /partials/notes.md?)
```

A reference that names no fragment in the expected shape is reported as written:

```text
file="note.md" names no partial — expected file="/partials/<name>.md" from the project root
file="/partials/note.txt" is not a markdown fragment — expected a .md or .mdx file under /partials/
file="/partials/../pages/index.md" climbs out of /partials/ — expected a path under /partials/
```

A `file` has to be a string written on the page: a value computed when the page runs is not known at compile time, and the tag says so.

Two fragments that include each other fail the page with the chain, and the same chain carries a component that reaches back to a fragment that calls it:

```text
Circular include: /partials/a.md → /partials/b.md → /partials/a.md
```

A fragment that declares front matter fails the page naming the keys, because a partial carries body content only:

```text
partials/note.md declares front matter (title) — a partial carries body content only
```
