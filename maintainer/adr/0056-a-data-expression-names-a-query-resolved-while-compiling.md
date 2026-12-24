# ADR-0056 — A `data` expression names a query, resolved while the page compiles

Status: accepted
Date: 2026-12-23

## Context

A page names a widget's query in a `data` attribute. MDX gives two spellings: a string, `data="orders"`, and an expression, `data={orders}`. Only the string form worked. In the expression form MDX emits a bare identifier reference into the compiled module's scope, and nothing declares it, so the browser throws `ReferenceError: orders is not defined` while rendering: the route turns into the error page, and the compile never sees the name at all. That second consequence is the expensive one — a query file a page names this way cannot be read at build time, so it cannot be shipped with the page that uses it.

An author reaches for the expression form naturally: it is the ordinary JSX way to write a value, and an editor highlights it as code.

## Decision drivers

- An author's typo has to fail while the page compiles, at the attribute that wrote it, not at render.
- The page module carries only the query files the page uses, so `biac build` ships no unused SQL. A name must be known at compile time for a file to be read.
- Nothing a page writes may be evaluated in the reader's browser realm on our behalf.
- The widget's contract stays a string: one value kind reaches every widget, whichever way the page spelled it.
- MDX semantics stay unchanged: an expression means what MDX says it means.

## Options considered

| Option                                                              | Pro                                                                       | Con                                                                                                                |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Recma pass injecting a module-scope binding per declared block name | No change to the reader; `data={orders}` evaluates to a string            | Shadows a name the page's own ESM binds; changes what every expression in the page means; needs a binding per name |
| Resolve the name in the browser at run time (the SPA's registry)    | One place to change; a name could be computed                             | The build cannot read a file through a value it does not have, so per-page file closure is lost                    |
| Read the expression while compiling, and rewrite it to the string   | Both spellings compile to the same module; the build still knows the file | An expression the page binds keeps its run-time meaning, so the two cases must be told apart                       |
| Keep strings only                                                   | Nothing new                                                               | A valid JSX expression keeps blanking the page                                                                     |

## Decision

The compile reads a `data` value written as an expression:

- **Unbound identifier.** When the value is a bare identifier that the page's own ESM does not bind, it is the name of a query. A fence the page declares with that name wins; otherwise the name is a file, `queries/<name>.sql`, which the compile reads and ships exactly as it reads a `data="/queries/<name>"` string. Either way the attribute is rewritten to the string form — `data="orders"` or `data="/queries/<name>"` — so the compiled module never contains the expression.
- **Bound identifier.** When the page's own ESM binds the name, the page owns its value: the attribute keeps its run-time meaning and the build reads no file through it.
- **A name nothing declares.** The compile fails at the attribute, naming the closest fence name or file the page does declare, the same way a component call site reports an unknown `query`.
- **The reader is shared.** `unboundIdentifier` and `literalStrings` live in `src/engine/attribute-names.ts` and read the value the MDX parser produced; the ESTree shape stays inside that module.

The same reading for `filters`, `<Column>`, a component's `query` attribute and a fence's `{{ }}` tokens is deliberately not adopted yet: each surface has its own contract, and widening one rule across all of them multiplies what must agree.

## Consequences

- `data={orders}` and `data="orders"` compile to the same module, so a widget receives one value kind and the page never throws a `ReferenceError` from a mistyped name.
- Build closure survives the expression form: a file named either way is read, shipped and watched by `biac dev`.
- No recma pass, no injected bindings, and no page expression changes meaning. The include stage's binding rules and the attribute reader stay the only places that decide what a name is.
- A new surface that names a query differently can adopt `unboundIdentifier` with its own bound-name set rather than inventing a second reading.
