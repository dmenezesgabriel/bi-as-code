import type { MdxJsxAttribute } from "mdast-util-mdx-jsx";

// What a page writes inside a JSX attribute value, read once for every
// consumer that needs it — a filter id, a query file path, a block name. Each
// reader takes the value the MDX parser produced and reports the strings the
// page spelled in the source; an expression the compile cannot evaluate is
// never guessed at.

/** An attribute value written as an expression, with the ESTree the parser attached. */
type ValueExpression = Extract<
  NonNullable<MdxJsxAttribute["value"]>,
  { readonly type: "mdxJsxAttributeValueExpression" }
>;

/** The program an expression value carries. */
type ValueProgram = NonNullable<NonNullable<ValueExpression["data"]>["estree"]>;

/** The expression one attribute value spells, as ESTree. */
type SpelledExpression = Extract<
  ValueProgram["body"][number],
  { readonly type: "ExpressionStatement" }
>["expression"];

/**
 * The strings an attribute value spells out in the source: the string
 * itself, a string literal expression, or the string literals of an array
 * expression. A bare identifier is not one — it is a name only to a reader
 * that is told which names the page binds (`unboundIdentifier`).
 *
 * @example
 * literalStrings(attributeValue('<Table filters={["region", "edit"]} />'));
 * // → ["region", "edit"]
 */
export function literalStrings(value: MdxJsxAttribute["value"]): string[] {
  if (typeof value === "string") return [value];
  const expression = expressionOf(value);
  const candidates =
    expression?.type === "ArrayExpression" ? expression.elements : [expression];
  return candidates.flatMap((candidate) =>
    candidate?.type === "Literal" && typeof candidate.value === "string"
      ? [candidate.value]
      : [],
  );
}

/**
 * The name a `data` value spells when it is a bare identifier the page's own
 * ESM does not bind. Such an identifier can only be a name: evaluating it
 * throws a `ReferenceError` in the compiled page, so leaving it an expression
 * loses the page. A bound identifier is a run-time value the page owns, and a
 * name it may legitimately compute — so it yields nothing here.
 *
 * @example
 * unboundIdentifier(attributeValue("<Table data={orders} />"), new Set());
 * // → "orders"
 */
export function unboundIdentifier(
  value: MdxJsxAttribute["value"],
  bound: ReadonlySet<string>,
): string | undefined {
  const expression = expressionOf(value);
  if (expression?.type !== "Identifier") return undefined;
  return bound.has(expression.name) ? undefined : expression.name;
}

/** The one expression an attribute value carries, or undefined when it carries none. */
function expressionOf(
  value: MdxJsxAttribute["value"],
): SpelledExpression | undefined {
  if (typeof value === "string") return undefined;
  const statement = value?.data?.estree?.body[0];
  return statement?.type === "ExpressionStatement"
    ? statement.expression
    : undefined;
}
