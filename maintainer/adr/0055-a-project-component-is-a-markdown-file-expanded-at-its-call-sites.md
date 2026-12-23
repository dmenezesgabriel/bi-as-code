# ADR-0055 — A project component is a markdown file expanded at its call sites

Status: accepted
Date: 2026-12-23

## Context

A biac project writes pages in markdown and calls page tags: built-in widgets whose list lives in `src/contract/page-tags.ts`, plus `Partial`. Nothing lets a project author name a fragment of their own and call it from many pages with different values.

Three ways to give an author that power differ in what runs where:

- **A JavaScript or TSX module.** The page imports it and calls it as a tag. This is the most flexible and the only one that needs no compiler work, but it puts project code in the reader's browser realm with the page's own privileges: it can read the data layer, the session and the DOM, so every rule the compile enforces elsewhere becomes advisory.
- **A sandboxed iframe.** A registered name mounts an external web app. It isolates code well, and isolates it from everything else too: the page's theme tokens, filters, printing, keyboard traversal and text selection stop at the frame, and the frame's interior is out of reach of both readers and agents.
- **Markdown with declared attributes, spliced at compile time.** The component is data the compiler reads and validates; it contributes page nodes and nothing else, so it inherits the page's styling, filters and accessibility because it is made of the same tags a page writes.

## Decision drivers

- Nothing a project writes may run in the app's realm with the page's privileges.
- A call site is checked while the page compiles, at the attribute that is wrong, not at run time.
- A component that can do anything cannot be validated; a typed attribute surface can.
- One registration for a tag: the file, discovered from disk, with no manifest to keep in step.
- The reader gets the same behaviour whether a figure comes from a page or from a component.

## Options considered

| Option                       | Pro                                                       | Con                                                                                                    |
| ---------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Project JS/TSX module        | Any behaviour; no new compile stage                       | Project code runs with the page's privileges; no attribute schema to check at the call site            |
| Sandboxed iframe component   | Strong isolation                                          | Themed, filtered, printable and accessible only by re-implementing all of it inside the frame          |
| Markdown + typed attributes  | Data the compile validates; inherits the page's behaviour | Bounded to what the compile can check; no slots, no arbitrary code                                     |
| No project components at all | Nothing new to secure or document                         | A project with a repeated figure copies it into every page, or writes a built-in widget it cannot ship |

## Decision

A project registers a page tag by placing a markdown file directly in its top-level `components/` directory. The file's stem, PascalCase, is the tag: `components/KpiCard.md` is `<KpiCard />`. The file is the registration — there is no manifest — and every rule a component must satisfy fails the project at that file, before a page calls it.

- **Declaration.** Front matter carries `description` and `attributes` only. An attribute declares one of four types — `string`, `number`, `boolean`, `query` — with `required`, `default`, `description` and, for a string, `options`. A type the compile cannot check is refused rather than accepted and ignored.
- **Expansion.** The compile splices the body at every call site, substituting `{{$name}}` with the value the call site passed or the declaration's default, in body text, in a string attribute and in SQL. Inside a sql fence the substitution follows the position it stands in: quote-doubled in a literal, doubled in a quoted identifier, verbatim as a name or number, and a compile error where a comment or a dollar-quoted string could not carry the value exactly. The browser's own tokens (`{{$translations.…}}`, `{{params.x}}`, `{{/queries/path}}`, `{{block}}`) are left for the browser.
- **Per-call queries.** A body's own named sql fence is copied per call site and renamed `<Tag>@<ordinal>:<name>`, and the body's `data=` and `{{ name }}` references follow. A page's own fence name therefore may contain neither `@` nor `:`, which is what keeps an expanded name from ever equalling a page's.
- **Call-site checking.** Every declared attribute is checked whether or not the body reads it: an undeclared name (with a did-you-mean), a missing required one, a value of the wrong type, a value outside `options`, a value computed on the page, and a `query` naming no fence and no `/queries/` file. Each error is located at the attribute of the call site and names the component file.
- **The tag vocabulary has one source per kind.** Built-ins, `Partial`, the project's components and the names the page's own ESM binds are the tags a page may write. A PascalCase tag in none of them fails the compile at the tag, suggesting the closest name any of them holds; a page's own binding or an imported component keeps compiling, as standard MDX requires.

## Consequences

- A component contributes page nodes, so it inherits the page's theme, filters, printing, keyboard order and text selection; and it cannot read data, the DOM or any state the page did not hand it. That is the whole of its safety.
- Slots and children are not part of the tag: a component is a whole fragment, and a page that needs a slot has to compose instead.
- `column`, `format`, `date_range`, `comparison` and `filter` attribute types wait for a compile-time column and filter catalog; a type that is not enforced would be a promise the compile does not keep.
- A body that declares its own `import` or `export` is spliced once per call site, so such a component can be called once on a page; a second call is a duplicate declaration. A binding a component needs belongs on the page, which the body can read.
- A `components/` directory created while `bin/biac dev` runs is not reported by the file watcher: the page that failed on the first component is recovered by saving that page or restarting the server, and later edits hot-update.
- Instance names are ordinal per page, not a hash, so two identical call sites get two queries rather than a shared one. The cost is duplicate SQL; a hash's cost is two call sites silently sharing one query, which no page can debug.
- This registry is the project's contribution shape, not a kernel plugin boundary: it loads no code, isolates nothing and declares no capability. A kernel plugin boundary with kernel-enforced capability is a separate decision, and it needs its own ADR.
