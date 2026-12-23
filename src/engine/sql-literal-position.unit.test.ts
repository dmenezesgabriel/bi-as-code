import { describe, expect, it } from "vitest";
import { sqlValueAt, type SqlSubstitution } from "./sql-literal-position.js";

/** The offset of `marker` in `sql`, as the substitution sees it. */
function offsetOf(sql: string, marker: string): number {
  const offset = sql.indexOf(marker);
  if (offset === -1)
    throw new Error(
      `expected ${JSON.stringify(marker)} in ${JSON.stringify(sql)}`,
    );
  return offset;
}

/** The substitution at the marker, read the way the compiler reads it. */
function valueAt(sql: string, value: string, marker = "{{"): SqlSubstitution {
  return sqlValueAt(sql, offsetOf(sql, marker), value);
}

function textOf(result: SqlSubstitution): string {
  if (!result.ok)
    throw new Error(`expected a substitution, got: ${result.reason}`);
  return result.text;
}

function reasonOf(result: SqlSubstitution): string {
  if (result.ok)
    throw new Error(`expected a refusal, got ${JSON.stringify(result.text)}`);
  return result.reason;
}

describe("a value substituted into sql", () => {
  it("doubles its quotes inside a single-quoted literal", () => {
    expect(textOf(valueAt("select '{{ }}' as v", "O'Brien"))).toBe("O''Brien");
  });

  it("keeps its value verbatim outside any literal", () => {
    expect(textOf(valueAt("select {{ }} as v", "O'Brien"))).toBe("O'Brien");
  });

  it("keeps a column name verbatim, quotes and all", () => {
    expect(textOf(valueAt("select {{ }} from sales", "o'brien"))).toBe(
      "o'brien",
    );
  });

  it("doubles its quotes inside a double-quoted identifier", () => {
    expect(textOf(valueAt('select "{{ }}" from sales', 'a"b'))).toBe('a""b');
  });

  it("leaves a value inside a line comment alone", () => {
    expect(textOf(valueAt("select 1 as v -- {{ }}", "note"))).toBe("note");
  });

  it("leaves a value inside a block comment alone", () => {
    expect(textOf(valueAt("select 1 /* {{ }} */ as v", "note"))).toBe("note");
  });

  it("doubles its backslashes and its quotes inside an escape string", () => {
    expect(textOf(valueAt("select E'{{ }}' as v", "a\\'; drop"))).toBe(
      "a\\\\''; drop",
    );
    expect(textOf(valueAt("select e'{{ }}' as v", "a\\'; drop"))).toBe(
      "a\\\\''; drop",
    );
  });

  it("keeps a trailing backslash from escaping an escape string's closing quote", () => {
    expect(textOf(valueAt("select E'{{ }}' as v", "a\\"))).toBe("a\\\\");
  });

  it("leaves a raw newline inside an escape string alone", () => {
    expect(textOf(valueAt("select E'{{ }}' as v", "a\nb"))).toBe("a\nb");
  });

  it("holds an E that continues a word as an ordinary literal", () => {
    expect(textOf(valueAt("select name'{{ }}'", "a\\b"))).toBe("a\\b");
    expect(textOf(valueAt("select aE'{{ }}'", "a'b"))).toBe("a''b");
    expect(textOf(valueAt("select E '{{ }}'", "a\\b"))).toBe("a\\b");
  });

  it("leaves a value inside a dollar-quoted string alone", () => {
    expect(textOf(valueAt("select $${{ }}$$ as v", "O'Brien"))).toBe("O'Brien");
  });

  it("leaves a value inside a tagged dollar-quoted string alone", () => {
    expect(textOf(valueAt("select $tag${{ }}$tag$ as v", "it's $$ fine"))).toBe(
      "it's $$ fine",
    );
  });
});

describe("a position that cannot hold the value", () => {
  it("refuses a value holding a NUL, which the engine reads as the statement's end", () => {
    expect(reasonOf(valueAt("select '{{ }}' as v", "a\u0000b"))).toContain(
      "NUL",
    );
    expect(reasonOf(valueAt("select {{ }} as v", "a\u0000b"))).toContain("NUL");
  });

  it("refuses an empty value inside a double-quoted identifier", () => {
    expect(reasonOf(valueAt('select 1 as "{{ }}"', ""))).toContain(
      "empty value",
    );
  });

  it("refuses a newline in a line comment, which the value would end", () => {
    expect(reasonOf(valueAt("select 1 -- {{ }}", "a\nselect 2"))).toContain(
      "line comment",
    );
  });

  it("refuses a value that closes a block comment", () => {
    expect(reasonOf(valueAt("select 1 /* {{ }} */", "*/ select 2"))).toContain(
      "block comment",
    );
  });

  it("refuses a value holding the closing tag of its dollar-quoted string", () => {
    expect(reasonOf(valueAt("select $${{ }}$$", "a$$b"))).toContain("$$");
  });

  it("refuses a value holding the closing tag of a named dollar-quoted string", () => {
    expect(reasonOf(valueAt("select $q${{ }}$q$", "a$q$b"))).toContain("$q$");
  });

  it("holds a value naming another dollar tag inside a dollar-quoted string", () => {
    expect(textOf(valueAt("select $q${{ }}$q$", "it's $$ fine"))).toBe(
      "it's $$ fine",
    );
  });
});

describe("finding where a token stands", () => {
  it("does not mistake a doubled quote for the end of its literal", () => {
    const sql = "select 'it''s {{ }}' as v";

    expect(textOf(valueAt(sql, "O'Brien"))).toBe("O''Brien");
  });

  it("reads the literal after one holding a doubled quote", () => {
    const sql = "select 'it''s', '{{ }}' as v";
    const offset = sql.lastIndexOf("{{");

    expect(textOf(sqlValueAt(sql, offset, "a'b"))).toBe("a''b");
  });

  it("finds a token after an escaped quote inside an escape string", () => {
    expect(textOf(valueAt("select E'a\\'{{ }}' as v", "a\\b"))).toBe("a\\\\b");
  });

  it("reads the literal after an escape string's escaped quote", () => {
    expect(textOf(valueAt("select E'a\\'', '{{ }}' as v", "O'Brien"))).toBe(
      "O''Brien",
    );
  });

  it("treats a lone $ as code rather than a dollar-quoted string", () => {
    expect(textOf(valueAt("select $1, {{ }}", "O'Brien"))).toBe("O'Brien");
  });

  it("treats an apostrophe in a line comment as the comment's own text", () => {
    const sql = "select '{{ }}' -- don't\n";

    expect(textOf(valueAt(sql, "a'b"))).toBe("a''b");
  });

  it("reads an unterminated literal as one still open at the token", () => {
    expect(textOf(valueAt("select '{{ }}", "a'b"))).toBe("a''b");
  });
});
