import { sql } from "@codemirror/lang-sql";
import type { Extension } from "@codemirror/state";

/**
 * SQL highlighting for a surface that holds a bare statement, such as the
 * query console, rather than a page source. `sql()` is the same StandardSQL
 * grammar `pageSourceLanguage` nests in a fence body — so a statement
 * highlights exactly as the same text does inside a fence, and a dialect
 * chosen here alone would make the two drift — plus the keyword completion
 * a fence body has no room for.
 *
 * @example
 * new EditorView({ extensions: [basicSetup, sqlLanguage()] });
 */
export function sqlLanguage(): Extension {
  return sql();
}
