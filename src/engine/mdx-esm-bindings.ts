import type { MdxjsEsm } from "mdast-util-mdxjs-esm";

/** The ESTree program `remark-mdx` attaches to every `mdxjsEsm` node. */
type EsmProgram = NonNullable<NonNullable<MdxjsEsm["data"]>["estree"]>;

/** One top-level statement of that program. */
type EsmStatement = EsmProgram["body"][number];

/**
 * Every name one MDX ESM block binds in the page's module scope: the local of
 * a default, named, renamed or namespace import, and the name an `export const`
 * (destructuring included), `export function`, `export class` or named default
 * declaration introduces. A re-export from another module binds nothing here,
 * and neither does an anonymous default export — MDX resolves a JSX name from
 * the module scope before the components map, so only these names can be a
 * tag the page itself supplies.
 *
 * Read from the ESTree program the MDX parser attaches, never from the block's
 * text: a name inside a comment or a string is not a binding.
 *
 * @example
 * boundNames(esmNode); // ["Chart"] for `import Chart from './Chart.jsx'`
 */
export function boundNames(esm: MdxjsEsm): readonly string[] {
  const program = esm.data?.estree;
  if (program === undefined || program === null) return [];
  const names: string[] = [];
  for (const statement of program.body) statementNames(statement, names);
  return names;
}

function statementNames(statement: EsmStatement, names: string[]): void {
  if (statement.type === "ImportDeclaration") {
    for (const specifier of statement.specifiers)
      names.push(specifier.local.name);
    return;
  }
  if (
    statement.type === "ExportNamedDeclaration" ||
    statement.type === "ExportDefaultDeclaration"
  ) {
    declaredNames(statement.declaration, names);
    return;
  }
  if (statement.type === "ExportAllDeclaration") {
    // `export * as ns` binds `ns`; a string export name binds nothing a tag
    // could write, since a tag name is an identifier.
    const exported = statement.exported;
    if (
      exported !== null &&
      exported !== undefined &&
      exported.type === "Identifier"
    )
      names.push(exported.name);
  }
}

/** The name a declaration introduces, if it introduces one. */
function declaredNames(
  declaration: Declaration | null | undefined,
  names: string[],
): void {
  if (declaration === null || declaration === undefined) return;
  if (declaration.type === "VariableDeclaration") {
    for (const declarator of declaration.declarations)
      patternNames(declarator.id, names);
    return;
  }
  if (
    declaration.type === "FunctionDeclaration" ||
    declaration.type === "ClassDeclaration"
  ) {
    if (declaration.id !== null) names.push(declaration.id.name);
  }
}

/** Every name a binding pattern introduces, however deeply it nests. */
function patternNames(pattern: BindingPattern, names: string[]): void {
  if (pattern.type === "Identifier") {
    names.push(pattern.name);
    return;
  }
  if (pattern.type === "ObjectPattern")
    return objectPatternNames(pattern, names);
  if (pattern.type === "ArrayPattern") return arrayPatternNames(pattern, names);
  if (pattern.type === "AssignmentPattern")
    return patternNames(pattern.left, names);
  if (pattern.type === "RestElement") patternNames(pattern.argument, names);
}

/** The names an object pattern binds: each property's target, and a rest's. */
function objectPatternNames(pattern: ObjectBinding, names: string[]): void {
  for (const property of pattern.properties) {
    if (property.type === "RestElement") patternNames(property.argument, names);
    else patternNames(property.value, names);
  }
}

/** The names an array pattern binds; a hole between commas binds none. */
function arrayPatternNames(pattern: ArrayBinding, names: string[]): void {
  for (const element of pattern.elements)
    if (element !== null) patternNames(element, names);
}

/** An object destructuring target. */
type ObjectBinding = Extract<
  BindingPattern,
  { readonly type: "ObjectPattern" }
>;

/** An array destructuring target. */
type ArrayBinding = Extract<BindingPattern, { readonly type: "ArrayPattern" }>;

/** A destructuring target: one of the ESTree shapes a declaration binds. */
type BindingPattern = Extract<
  Declaration,
  { readonly type: "VariableDeclaration" }
>["declarations"][number]["id"];

/** Whatever an `export …` statement declares — a declaration, or a default expression. */
type Declaration =
  | NonNullable<
      Extract<
        EsmStatement,
        { readonly type: "ExportNamedDeclaration" }
      >["declaration"]
    >
  | Extract<
      EsmStatement,
      { readonly type: "ExportDefaultDeclaration" }
    >["declaration"];
