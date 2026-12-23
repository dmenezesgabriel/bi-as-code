import type { Code, Nodes, Parents, Root, RootContent, Text } from "mdast";
import type { MdxJsxFlowElement, MdxJsxTextElement } from "mdast-util-mdx-jsx";
import { visit } from "unist-util-visit";
import { didYouMean } from "./closest-key.js";
import {
  declaredAttribute,
  type ComponentAttributeValue,
  type ComponentAttributes,
} from "./component-attribute-schema.js";
import { projectFileError } from "./project-file-error.js";
import { TEMPLATE_TOKEN } from "./query-files.js";
import { sqlValueAt } from "./sql-literal-position.js";

/** A JSX element written in a component's body, in flow or in prose. */
type BodyElement = MdxJsxFlowElement | MdxJsxTextElement;

/** A JSX expression written in a component's body, in flow or in prose. */
type BodyExpression = Extract<
  Nodes,
  { type: "mdxTextExpression" | "mdxFlowExpression" }
>;

/**
 * One call site of one component: what it passed, and how its own failures
 * reach the author. The caller owns the presentation — a page's tag fails the
 * page at its line — so this module decides only what is wrong.
 */
export interface ComponentCallSite {
  /** The tag the page wrote: `KpiCard`. */
  readonly tag: string;
  /** 1-based among this tag's call sites on the page, in page order. */
  readonly ordinal: number;
  /** The literals the call site passed; an attribute absent here has no value. */
  readonly values: Readonly<Record<string, ComponentAttributeValue>>;
  /** The component's own file, e.g. `components/KpiCard.md`. */
  readonly file: string;
  /** Fails the page at this call site. */
  readonly fail: (message: string) => never;
}

/**
 * The name one call site gives one of a component's sql blocks. Two calls of
 * one component cannot collide because their ordinals differ, and `@` and `:`
 * are reserved in a page's own fence names, so an expanded name can never
 * equal one a page wrote.
 *
 * @example
 * scopedBlockName("KpiCard", 2, "total"); // → "KpiCard@2:total"
 */
export function scopedBlockName(
  tag: string,
  ordinal: number,
  name: string,
): string {
  return `${tag}@${ordinal}:${name}`;
}

/**
 * Rewrites a component's body into the nodes its call site contributes: the
 * body's own sql blocks are renamed for this call site (its `data=` and
 * `{{ name }}` references follow them), then every `{{$name}}` is replaced by
 * the value the call site passed or the declaration's default.
 *
 * Runs before the body is spliced, so later stages — the query registry, the
 * error catalog — see plain page content and never learn a tag was called. An
 * attribute variable nothing provides fails the compile instead of leaving a
 * hole: the body author sees an undeclared name at their file, and a call site
 * that omits a value the body reads sees the attribute it owes.
 *
 * @example
 * const body = processor.parse("## {{$title}}\n");
 * expandComponent(body, { title: { type: "string", required: true } }, {
 *   tag: "KpiCard", ordinal: 1, values: { title: "Q4" },
 *   file: "components/KpiCard.md", fail: page.fail,
 * }); // → the heading now reads "Q4"
 */
export function expandComponent(
  body: Root,
  attributes: ComponentAttributes,
  callSite: ComponentCallSite,
): void {
  renameLocalBlocks(body, localBlockNames(body), callSite);
  substituteAttributes(body, attributes, callSite);
}

/** The sql block names a component's body defines — the only names scoping may touch. */
function localBlockNames(body: Root): Set<string> {
  const names = new Set<string>();
  visit(body, "code", (node) => {
    const name = blockName(node);
    if (name !== undefined) names.add(name);
  });
  return names;
}

/** A fence's positional name, or undefined when it is not a named sql block. */
function blockName(node: Code): string | undefined {
  if (node.lang !== "sql") return undefined;
  const meta = node.meta?.trim();
  if (!meta) return undefined;
  return meta.split(/\s+/)[0];
}

/**
 * Renames every block the body defines and every reference to one of them, so
 * two calls of the component keep their SQL apart from each other and from the
 * page. Exact and delimited: a bare `total` in SQL is a column, never a
 * reference, so no rewriting can corrupt one.
 */
function renameLocalBlocks(
  body: Root,
  local: ReadonlySet<string>,
  callSite: ComponentCallSite,
): void {
  if (local.size === 0) return;
  const scoped = (name: string): string =>
    scopedBlockName(callSite.tag, callSite.ordinal, name);
  visit(body, (node) => {
    if (node.type === "code") renameFence(node, local, scoped);
    if (isBodyElement(node)) renameDataAttributes(node, local, scoped);
  });
}

function renameFence(
  node: Code,
  local: ReadonlySet<string>,
  scoped: (name: string) => string,
): void {
  if (node.lang !== "sql") return;
  const name = blockName(node);
  if (name !== undefined && local.has(name))
    node.meta = scopedMeta(node, name, scoped(name));
  node.value = rewriteBlockReferences(node.value, local, scoped);
}

/** The block's name moves; its `echo`/`display` flags stay where they were. */
function scopedMeta(node: Code, name: string, scoped: string): string {
  return scoped + (node.meta ?? "").trim().slice(name.length);
}

/** `{{ total }}` between sibling blocks of one component, renamed exactly. */
function rewriteBlockReferences(
  sql: string,
  local: ReadonlySet<string>,
  scoped: (name: string) => string,
): string {
  return sql.replace(TEMPLATE_TOKEN, (whole: string, inner: string) => {
    const token = inner.trim();
    return local.has(token) ? whole.replace(token, scoped(token)) : whole;
  });
}

/** A widget's `data=` naming one of the body's own blocks follows the rename. */
function renameDataAttributes(
  element: BodyElement,
  local: ReadonlySet<string>,
  scoped: (name: string) => string,
): void {
  for (const attribute of element.attributes) {
    if (attribute.type !== "mdxJsxAttribute") continue;
    if (attribute.name !== "data") continue;
    const written = stringValue(attribute.value)?.trim();
    if (written === undefined || !local.has(written)) continue;
    attribute.value = scoped(written);
  }
}

function stringValue(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

/**
 * Replaces `{{$name}}` wherever a body can read an attribute: its sql fences,
 * the string attributes of the widgets it writes, and a `{{$name}}` alone in
 * text or prose. An expression that is no attribute variable — `{count}` — is
 * the page's own JavaScript and stays.
 *
 * A token in a sql fence is written for the region it stands in: inside a
 * single-quoted literal the value's quotes are doubled, so
 * `where name = '{{$name}}'` keeps an apostrophe; inside an `E'…'` escape
 * string its backslashes double too, so a value never escapes the quote;
 * outside any literal it is
 * the author's SQL text and stays verbatim, which is how a component takes a
 * column name. A position that cannot hold the value exactly — a line
 * comment, a dollar-quoted string — fails the compile at the component file.
 */
function substituteAttributes(
  body: Root,
  attributes: ComponentAttributes,
  callSite: ComponentCallSite,
): void {
  const values = providedValues(attributes, callSite);
  const read = (name: string, node: Nodes): string =>
    attributeText(name, values, attributes, callSite, node);
  visit(body, "code", (node) => {
    node.value =
      node.lang === "sql"
        ? replaceSqlTokens(node, (name, offset) =>
            sqlAttributeText(name, offset, node, read, callSite),
          )
        : replaceAttributeTokens(node.value, (name) => read(name, node));
  });
  visit(body, (node, index, parent) => {
    if (isBodyElement(node)) substituteInElement(node, read);
    if (!isBodyExpression(node) || parent === undefined || index === undefined)
      return;
    substituteExpression(node, index, parent, (name) => read(name, node));
  });
}

/** A value written where its token stands in a sql fence, or the file's own defect. */
function sqlAttributeText(
  name: string,
  offset: number,
  node: Code,
  read: (name: string, node: Nodes) => string,
  callSite: ComponentCallSite,
): string {
  const value = read(name, node);
  const substituted = sqlValueAt(node.value, offset, value);
  if (substituted.ok) return substituted.text;
  throw projectFileError(
    callSite.file,
    `{{$${name}}} ${substituted.reason}`,
    node.position?.start,
  );
}

/** Every attribute variable in a sql fence, its value written for its position. */
function replaceSqlTokens(
  node: Code,
  valueOf: (name: string, offset: number) => string,
): string {
  return node.value.replace(
    TEMPLATE_TOKEN,
    (whole: string, inner: string, offset: number) => {
      const name = attributeNameOf(inner);
      return name === undefined ? whole : valueOf(name, offset);
    },
  );
}

/** Substitutes in every string attribute the element writes. */
function substituteInElement(
  element: BodyElement,
  read: (name: string, node: Nodes) => string,
): void {
  for (const attribute of element.attributes) {
    if (attribute.type !== "mdxJsxAttribute") continue;
    const value = stringValue(attribute.value);
    if (value === undefined) continue;
    attribute.value = replaceAttributeTokens(value, (name) =>
      read(name, element),
    );
  }
}

/** The engine's own binding, which a component's SQL reads and expansion leaves alone. */
const TRANSLATION_VARIABLE = "$translations.";

/**
 * The attribute an `{{…}}` token reads, or undefined when it reads anything
 * else: `{{params.x}}`, `{{/queries/x}}` and `{{block}}` are the page's own
 * tokens, and `{{$translations.x}}` is bound in the browser.
 */
function attributeNameOf(inner: string): string | undefined {
  const token = inner.trim();
  if (!token.startsWith("$")) return undefined;
  if (token.startsWith(TRANSLATION_VARIABLE)) return undefined;
  return token.slice(1).trim();
}

/** Every attribute variable in a text carrier, replaced by what it names. */
function replaceAttributeTokens(
  text: string,
  valueOf: (name: string) => string,
): string {
  return text.replace(TEMPLATE_TOKEN, (whole: string, inner: string) => {
    const name = attributeNameOf(inner);
    return name === undefined ? whole : valueOf(name);
  });
}

/** A `{{$name}}` alone parses as one expression holding `{$name}`. */
const ATTRIBUTE_EXPRESSION = /^\{([^{}]*)\}$/;

function isBodyExpression(value: Nodes): value is BodyExpression {
  return (
    value.type === "mdxTextExpression" || value.type === "mdxFlowExpression"
  );
}

/** A `{{$name}}` alone is one expression node; the text it names takes its place. */
function substituteExpression(
  node: BodyExpression,
  index: number,
  parent: Parents,
  valueOf: (name: string) => string,
): void {
  const match = ATTRIBUTE_EXPRESSION.exec(node.value);
  if (match === null) return;
  const name = attributeNameOf(match[1] ?? "");
  if (name === undefined) return;
  const text = valueOf(name);
  (parent.children as RootContent[])[index] =
    node.type === "mdxFlowExpression" ? textParagraph(text) : textNode(text);
}

function textParagraph(text: string): RootContent {
  return { type: "paragraph", children: [textNode(text)] };
}

function textNode(text: string): Text {
  return { type: "text", value: text };
}

/** The text of every declared attribute the call site gave a value to. */
function providedValues(
  attributes: ComponentAttributes,
  callSite: ComponentCallSite,
): ReadonlyMap<string, string> {
  const values = new Map<string, string>();
  for (const [name, declaration] of Object.entries(attributes)) {
    const passed = Object.hasOwn(callSite.values, name)
      ? callSite.values[name]
      : declaration.default;
    if (passed === undefined) continue;
    values.set(name, String(passed));
  }
  return values;
}

/** What one `{{$name}}` stands for, or why the compile cannot know it. */
function attributeText(
  name: string,
  values: ReadonlyMap<string, string>,
  attributes: ComponentAttributes,
  callSite: ComponentCallSite,
  node: Nodes,
): string {
  const value = values.get(name);
  if (value !== undefined) return value;
  if (declaredAttribute(attributes, name) !== undefined)
    return callSite.fail(unprovidedAttribute(name, callSite));
  throw undeclaredAttribute(name, attributes, callSite.file, node);
}

/** A name the body reads that the component never declares: the body's own mistake. */
function undeclaredAttribute(
  name: string,
  attributes: ComponentAttributes,
  file: string,
  node: Nodes,
): Error {
  const declared = Object.keys(attributes);
  return projectFileError(
    file,
    `{{$${name}}} names no attribute — ${file} declares ${declared.join(", ")}${didYouMean(name, declared)}`,
    node.position?.start,
  );
}

/** A value the call site owes: the body reads it, nothing supplies it. */
function unprovidedAttribute(
  name: string,
  callSite: ComponentCallSite,
): string {
  return `{{$${name}}} has no value at this call site — <${callSite.tag}> passes no "${name}" and the component declares no default; expected ${name}="…"`;
}

function isBodyElement(node: Nodes): node is BodyElement {
  return node.type === "mdxJsxFlowElement" || node.type === "mdxJsxTextElement";
}
