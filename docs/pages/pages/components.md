---
title: Components
icon: package
sidebar_position: 108
keywords:
  [
    component,
    components,
    reusable,
    tag,
    attributes,
    props,
    project component,
    substitution,
    <KpiCard>,
  ]
---

# Components

A project can register its own page tag: a markdown file under `components/` whose name is the tag, whose front matter declares the attributes a page passes, and whose body appears wherever a page calls it — one component, many call sites, checked while the page compiles.

```text
components/KpiCard.md
```

```md
---
description: One figure with its label
attributes:
  title:
    type: string
    required: true
  data:
    type: query
---

## {{$title}}

<BigValue data="{{$data}}" column="total" />
```

A page calls it as it calls a built-in component:

````md
```sql monthly_revenue
select sum(revenue) as total from orders
```

<KpiCard title="Revenue, this year" data="monthly_revenue" />
````

## A live example

This site registers its own card, `docs/components/KpiCard.md`, so the two figures below come from a component file rather than from a page — the same tag, twice, over one fence that sums this project's quarterly revenue:

```sql quarter_revenue
select sum(revenue) as revenue, avg(margin) as margin
from quarters
```

<Row>
  <KpiCard title="Revenue, four quarters" data="quarter_revenue" format="usd0m" />
  <KpiCard title="Average margin" data="quarter_revenue" column="margin" format="pct1" />
</Row>

Neither figure is hand-written in this page: the title, the column and the format are the attributes the two call sites pass, and the file's body draws the widget.

## Where a component lives

| Rule              | Value                                                                       |
| ----------------- | --------------------------------------------------------------------------- |
| Directory         | the project's top-level `components/`, never a nested folder                |
| File              | markdown, `.md` or `.mdx`                                                   |
| Tag name          | the file's stem, PascalCase: `components/KpiCard.md` is `<KpiCard />`       |
| Registration      | none — the file is the registration, so it is checked before a page uses it |
| A built-in name   | refused: a project component may not shadow a built-in tag                  |
| Front-matter keys | `description` and `attributes` only                                         |

## Declaring attributes

Every attribute a page may pass is declared under `attributes:`, one mapping per name. A name is a lowercase letter followed by letters or digits, because the same name is written three ways: `title="…"` at the call site, `{{$title}}` in the body's text and SQL.

| Key           | Type    | Required | What it means                                                       |
| ------------- | ------- | -------- | ------------------------------------------------------------------- |
| `type`        | enum    | yes      | `string`, `number`, `boolean` or `query`                            |
| `required`    | boolean | no       | the call site must pass it, unless a `default` supplies it          |
| `default`     | literal | no       | used when the call site omits the attribute; checked against `type` |
| `description` | string  | no       | prose for whoever reads the component                               |
| `options`     | list    | no       | the only values a `string` attribute may take                       |

Only these four types exist, and every one is enforced at the call site: a type the compile cannot check would be a promise it does not keep.

## Calling a component

The tag takes literal attributes and no children; a component is a whole fragment.

| Written                       | Result                                                    |
| ----------------------------- | --------------------------------------------------------- |
| `<KpiCard title="Revenue" />` | the value is the text `Revenue`                           |
| `<KpiCard live />`            | `true`, for a `boolean` attribute                         |
| `<KpiCard title={region} />`  | no — a value computed on the page is not known at compile |
| `<KpiCard {...props} />`      | no — a spread is computed when the page runs              |
| `<KpiCard>extra</KpiCard>`    | no — a component is a whole fragment, with no slot        |

## Substitution

`{{$name}}` in the component's body is replaced by the value the call site passed, or by the declaration's default. It works in body text, in a widget's string attribute, and in SQL. The engine's own tokens are left alone: `{{$translations.key}}` is bound in the browser, and `{{params.x}}`, `{{/queries/path}}` and `{{block}}` are the page's.

Inside a sql fence the token is written for where it stands, so a value arrives as the text it is:

| Where `{{$name}}` stands                | What the value becomes                                                                                |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| inside a single-quoted literal `'…'`    | text; its own `'` is doubled, so `O'Brien` arrives as `O''Brien` and the string still reads `O'Brien` |
| inside a double-quoted identifier `"…"` | an identifier; its own `"` is doubled                                                                 |
| inside `$$…$$` or `$tag$…$tag$`         | verbatim; a value holding that closing tag fails the compile instead of ending the string early       |
| inside a comment                        | verbatim; a newline in a line comment, or `*/` in a block comment, fails the compile                  |
| anywhere else                           | verbatim — a column, a table, a number: `select {{$column}} from sales` needs no quoting              |

A value holding a NUL character fails the compile wherever it stands, because the SQL engine reads a NUL as the end of the statement. A fence that is not ` ```sql ` is text: a token in it is replaced verbatim.

```md
where name = '{{$name}}' → where name = 'O''Brien'
select {{$column}} as v → select region as v
```

## Attributes of type `query`

A `query` attribute names a result the component hands to a widget — usually `data="{{$data}}"`. The value may name:

- a named ` ```sql ` fence on the page, including one a partial or another component contributes;
- a `/queries/<path>` file the project ships, as `data=` names one.

The check runs after every include has been spliced, so the fence may appear anywhere on the page. A value naming neither fails the page at the attribute, naming the closest block or file. A `default` is checked the same way, and the error says the value came from the declaration.

## The blocks a component contributes

A component may declare its own named sql fences. Each call site gets its own copy, named `<Tag>@<ordinal>:<name>` — `KpiCard@2:total` is the second `<KpiCard />` on the page — so two calls of one component never collide, and neither collides with a page's own fence. The body's `data=` attributes and its `{{ name }}` references follow the rename; nothing else has to be written.

A page's own fence name may not contain `@` or `:`, which is what keeps the two apart.

## Limits

Two behaviours to know before an author's first component, each with what it looks like and what to do.

### A `components/` directory created while the server runs

`bin/biac dev` watches `components/` so a new file reaches the pages that call it. A directory that did not exist when the server started is not watched, so creating `components/` — and the first component in it — is not reported. A page that failed on `<KpiCard />` keeps failing, and reloading the browser does not help: the compiled page is already cached.

Save the page that calls the component (any edit to it, even one that changes nothing), or restart `bin/biac dev`. From the first compile that reads the file, later edits to that component hot-update like every other file. Creating `components/` before starting the server avoids the state entirely.

### A body with its own `import` or `export`

A component body is spliced at every call site, so an ESM block in it appears once per call. Called once, it compiles and the body reads its own binding; called twice on one page, the page fails to render because the module declares the name twice:

```text
This page failed to render

Identifier 'answer' has already been declared
```

That is the message for `export const answer = 42` in the body. An `import` fails the same way, naming the imported binding — `Identifier 'useState' has already been declared` — and the browser console carries the same `SyntaxError`. Neither names the component file.

Declare the binding once on the page instead: the body is spliced into the page's module, so a page-level `export const answer = 42` is read by every call and the component can be called any number of times.

## Errors

Every rule below fails the page at the call site — the attribute's own line and column — and names the component file:

| The page wrote                                 | What it says                                                               |
| ---------------------------------------------- | -------------------------------------------------------------------------- |
| an attribute nothing declares                  | `has no attribute "titel" — it declares title, data (did you mean title?)` |
| an attribute the body reads and the page omits | `needs "title" — it is required, and this call site passes no value…`      |
| a value the declared type does not hold        | `score="many" on <KpiCard> — expected a number`                            |
| a value outside `options`                      | `trend="flat" on <KpiCard> — expected one of up, down`                     |
| a query naming no block and no file            | `names no sql block on this page and no /queries/ file`                    |
| the same attribute twice                       | `period on <KpiCard> — written twice; expected one value`                  |

A defect in the body is the component's own and is reported at the component file:

| The body wrote                       | What it says                                                               |
| ------------------------------------ | -------------------------------------------------------------------------- |
| `{{$titel}}`, which nothing declares | `{{$titel}} names no attribute … (did you mean title?)`                    |
| a value no position can hold         | `{{$name}} inside a $$-quoted string, whose closing $$ the value contains` |

A tag that is neither a built-in nor a component fails the page at the tag, suggesting the closest tag either list holds:

| The page wrote                              | What it says                                                                                                      |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `<KpiKard />`, with `components/KpiCard.md` | `<KpiKard>: unknown page tag, expected a built-in tag or a component file in components/ (did you mean KpiCard?)` |

A component file that breaks a rule of its own — a lowercase or nested file name, two files with one stem, an unknown front-matter key, a malformed declaration — fails the project at that file, before a page calls it.
