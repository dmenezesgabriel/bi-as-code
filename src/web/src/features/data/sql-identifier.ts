/**
 * Quotes a name as a SQL identifier — embedded `"` doubled — so an
 * author-given table or column name can never break out of its slot.
 *
 * @example
 * identifier('odd"name'); // → '"odd""name"'
 */
export function identifier(name: string): string {
  return `"${name.replaceAll('"', '""')}"`;
}

/**
 * Quotes a value as a SQL string literal — embedded `'` doubled — so a path
 * or URL an author wrote can never break out of its slot.
 *
 * @example
 * stringLiteral("data/it's.csv"); // → "'data/it''s.csv'"
 */
export function stringLiteral(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}
