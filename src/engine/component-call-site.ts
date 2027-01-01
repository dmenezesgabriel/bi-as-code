import { didYouMean } from "./closest-key.js";
import {
  declaredAttribute,
  type ComponentAttributeDeclaration,
  type ComponentAttributeValue,
  type ComponentAttributes,
} from "./component-attribute-schema.js";
import type { PageQueryNames } from "./page-query-names.js";

/**
 * What a page wrote on one component tag, as the three forms a compile can
 * tell apart. A call site is the page's side of the contract: every value it
 * writes is checked against the declaration before the body is expanded, so
 * an attribute the body never reads is checked exactly as one it does.
 */

/** One attribute's written form. */
export type WrittenValue =
  | { readonly kind: "literal"; readonly text: string }
  | { readonly kind: "bare" }
  | { readonly kind: "computed" }
  | { readonly kind: "spread" };

/** One attribute as a page wrote it; a spread carries no name. */
export interface WrittenAttribute {
  readonly name?: string;
  readonly value: WrittenValue;
}

/** A call site's fault: which written attribute shows it, and what to say. */
export interface CallSiteFault {
  /** Index into the written attributes; absent when the tag as a whole is at fault. */
  readonly at?: number;
  readonly message: string;
}

/** A `query` value the page resolves once every include has been spliced. */
export interface QueryValue {
  /** Index of the attribute that supplies the value; absent for a default. */
  readonly at?: number;
  /** The attribute's name. */
  readonly name: string;
  /** The fence name or `/queries/<path>` it stands for. */
  readonly value: string;
  /** True when the component's own default supplies it, not the call site. */
  readonly fromDefault: boolean;
}

/** Everything a call site contributes, and everything wrong with it. */
export interface CallSitePlan {
  /** The literals the call site passed, typed as their declarations say. */
  readonly values: Readonly<Record<string, ComponentAttributeValue>>;
  /** The `query` values to resolve against the whole page. */
  readonly queries: readonly QueryValue[];
  /** What fails the compile, in the page's own order. */
  readonly faults: readonly CallSiteFault[];
}

/** What one written attribute turned into, or what is wrong with it. */
type CheckedValue =
  | { readonly ok: true; readonly value: string | boolean }
  | { readonly ok: false; readonly message: string };

// A number an author can write in an attribute: decimal digits with an
// optional sign, fraction and exponent. `Number("")` and `Number("0x10")`
// would both pass a looser check, and neither is what a value means here.
const NUMBER_TEXT = /^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/;

/**
 * Reads one call site against a component's declarations: every written
 * attribute is checked — unknown name, computed value, wrong type, a value
 * outside its options — then every required attribute nothing supplies. A
 * `query` value is collected rather than judged, because whether it names a
 * block or a file is a fact about the whole page, not about this tag.
 *
 * @example
 * planCallSite("KpiCard", { title: { type: "string", required: true } }, [
 *   { name: "title", value: { kind: "literal", text: "Q4" } },
 * ]);
 * // → { values: { title: "Q4" }, queries: [], faults: [] }
 */
export function planCallSite(
  tag: string,
  declared: ComponentAttributes,
  written: readonly WrittenAttribute[],
): CallSitePlan {
  const values: Record<string, ComponentAttributeValue> = Object.create(null);
  const queries: QueryValue[] = [];
  const faults: CallSiteFault[] = [];
  const written2 = new Set<string>();
  written.forEach((attribute, at) => {
    readAttribute(tag, declared, attribute, at, {
      values,
      queries,
      faults,
      written: written2,
    });
  });
  queries.push(...defaultQueries(declared, values));
  for (const name of requiredMissing(declared, values)) {
    faults.push({ message: requiredFault(tag, name) });
  }
  return { values, queries, faults };
}

/** What planning one tag fills, in the order the page wrote it. */
interface PlanParts {
  readonly values: Record<string, ComponentAttributeValue>;
  readonly queries: QueryValue[];
  readonly faults: CallSiteFault[];
  /** The names a value was already read for, so a repeat is caught. */
  readonly written: Set<string>;
}

function readAttribute(
  tag: string,
  declared: ComponentAttributes,
  attribute: WrittenAttribute,
  at: number,
  parts: PlanParts,
): void {
  if (attribute.value.kind === "spread") {
    parts.faults.push({ at, message: spreadFault(tag) });
    return;
  }
  const name = attribute.name ?? "";
  const declaration = declaredAttribute(declared, name);
  if (declaration === undefined) {
    parts.faults.push({ at, message: unknownFault(tag, name, declared) });
    return;
  }
  if (parts.written.has(name)) {
    parts.faults.push({ at, message: duplicateFault(tag, name) });
    return;
  }
  parts.written.add(name);
  const checked = checkedValue(tag, name, declaration, attribute.value);
  if (!checked.ok) {
    parts.faults.push({ at, message: checked.message });
    return;
  }
  parts.values[name] = checked.value;
  if (declaration.type === "query")
    parts.queries.push(queryOf(name, at, String(checked.value)));
}

/** One written value, checked against the type and options it must satisfy. */
function checkedValue(
  tag: string,
  name: string,
  declaration: ComponentAttributeDeclaration,
  written: WrittenValue,
): CheckedValue {
  if (written.kind === "computed")
    return { ok: false, message: computedFault(tag, name) };
  if (declaration.type === "boolean") return booleanValue(tag, name, written);
  if (written.kind === "bare")
    return { ok: false, message: bareMessage(tag, name, declaration.type) };
  const text = written.kind === "literal" ? written.text : "";
  return textValue(tag, name, declaration, text);
}

function booleanValue(
  tag: string,
  name: string,
  written: WrittenValue,
): CheckedValue {
  if (written.kind === "bare") return { ok: true, value: true };
  const text = written.kind === "literal" ? written.text.trim() : "";
  if (text === "true") return { ok: true, value: true };
  if (text === "false") return { ok: true, value: false };
  return { ok: false, message: booleanFault(tag, name, text) };
}

function textValue(
  tag: string,
  name: string,
  declaration: ComponentAttributeDeclaration,
  text: string,
): CheckedValue {
  if (declaration.type === "number" && !NUMBER_TEXT.test(text.trim()))
    return { ok: false, message: numberFault(tag, name, text) };
  if (declaration.options && !declaration.options.includes(text.trim()))
    return {
      ok: false,
      message: optionsFault(tag, name, text, declaration.options),
    };
  return { ok: true, value: text };
}

/** The query a declared `query` attribute stands for at this call site. */
function queryOf(name: string, at: number, value: string): QueryValue {
  return { at, name, value: value.trim(), fromDefault: false };
}

/** The queries a declaration's own default supplies, which no call site names. */
function defaultQueries(
  declared: ComponentAttributes,
  values: Readonly<Record<string, ComponentAttributeValue>>,
): QueryValue[] {
  return Object.entries(declared)
    .filter(
      ([name, declaration]) =>
        declaration.type === "query" &&
        declaration.default !== undefined &&
        !Object.hasOwn(values, name),
    )
    .map(([name, declaration]) => ({
      name,
      value: String(declaration.default).trim(),
      fromDefault: true,
    }));
}

/** The required attributes this call site supplies no value and no default for. */
function requiredMissing(
  declared: ComponentAttributes,
  values: Readonly<Record<string, ComponentAttributeValue>>,
): string[] {
  return Object.entries(declared)
    .filter(
      ([name, declaration]) =>
        declaration.required &&
        declaration.default === undefined &&
        !Object.hasOwn(values, name),
    )
    .map(([name]) => name);
}

/**
 * The `query` values that name no sql block on the page and no query file.
 * Read after the include stage: a call site may hand a component a block a
 * partial or a later fence on the page contributes.
 *
 * @example
 * queryFaults("KpiCard", [{ at: 1, name: "data", value: "x", fromDefault: false }],
 *   { blocks: ["totals"], files: ["/queries/sales/totals"] });
 * // → [{ at: 1, message: 'data="x" on <KpiCard> — names no sql block …' }]
 */
export function queryFaults(
  tag: string,
  queries: readonly QueryValue[],
  names: PageQueryNames,
): CallSiteFault[] {
  const known = [...names.blocks, ...names.files];
  const present = new Set(known);
  return queries
    .filter((query) => !present.has(query.value))
    .map((query) => ({
      at: query.at,
      message: unknownQueryFault(tag, query, known),
    }));
}

function unknownFault(
  tag: string,
  name: string,
  declared: ComponentAttributes,
): string {
  const names = Object.keys(declared);
  return `<${tag}> has no attribute "${name}" — it declares ${names.join(", ")}${didYouMean(name, names)}`;
}

function duplicateFault(tag: string, name: string): string {
  return `${name} on <${tag}> — written twice; expected one value`;
}

function computedFault(tag: string, name: string): string {
  return `${name} on <${tag}> — expected a literal; a value computed on the page is not known at compile`;
}

function spreadFault(tag: string): string {
  return `<${tag}> takes one value per attribute — a spread is computed when the page runs, and a component's attributes are known at compile`;
}

function bareMessage(
  tag: string,
  name: string,
  type: ComponentAttributeDeclaration["type"],
): string {
  if (type === "query")
    // Error text only, not HTML.
    // nosemgrep: javascript.lang.security.html-in-template-string
    return `${name} on <${tag}> — expected a query reference, write ${name}="<fence name>" or ${name}="/queries/<path>"`;
  return `${name} on <${tag}> — expected a ${type} value, write ${name}="…"`;
}

function numberFault(tag: string, name: string, text: string): string {
  return `${name}="${text}" on <${tag}> — expected a number`;
}

function booleanFault(tag: string, name: string, text: string): string {
  return `${name}="${text}" on <${tag}> — expected true or false, or write ${name} for true`;
}

function optionsFault(
  tag: string,
  name: string,
  text: string,
  options: readonly string[],
): string {
  return `${name}="${text}" on <${tag}> — expected one of ${options.join(", ")}`;
}

function requiredFault(tag: string, name: string): string {
  return `<${tag}> needs "${name}" — it is required, and this call site passes no value while the component declares no default`;
}

function unknownQueryFault(
  tag: string,
  query: QueryValue,
  known: readonly string[],
): string {
  const source = query.fromDefault
    ? "; the value is the default the component declares"
    : "";
  return `${query.name}="${query.value}" on <${tag}> — names no sql block on this page and no /queries/ file${source}${didYouMean(query.value, known)}`;
}
