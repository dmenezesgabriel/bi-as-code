/**
 * Which lexical region of a SQL statement a `{{$name}}` token stands in, and
 * what a value put there must look like. DuckDB's dialect decides: a value in
 * a single-quoted string is text and doubles its own quotes, a value in an
 * `E'…'` escape string also doubles its own backslashes (DuckDB 1.4.3 reads
 * `\n`, `\b` and `\\` there, and keeps a backslash literal in a plain
 * string), a value in a double-quoted identifier doubles its own quotes, a
 * value outside any of them is the SQL the author wrote (a column, a table, a
 * number) and stays verbatim, and what a comment or a dollar-quoted string
 * cannot escape fails the compile rather than closing the region early.
 *
 * The scanner is its own: `src/web/src/features/agent/read-only-sql.ts` asks
 * a different question (which statements a page may run) and the engine may
 * not import the browser package.
 */

/** A lexical region a value must respect when a token stands inside it. */
type SqlRegion =
  | "string"
  | "escape-string"
  | "identifier"
  | "dollar"
  | "line-comment"
  | "block-comment";

/** One region of a statement, as offsets into the SQL it was scanned from. */
interface SqlRegionSpan {
  readonly region: SqlRegion;
  /** Offset of the region's first character; its end is exclusive. */
  readonly start: number;
  readonly end: number;
  /** What the value may not contain where the region cannot escape it. */
  readonly close?: string;
}

/** A value written where its token stands, or why that position cannot hold it. */
export type SqlSubstitution =
  | { readonly ok: true; readonly text: string }
  | { readonly ok: false; readonly reason: string };

const DOLLAR_TAG = /^\$([A-Za-z_]\w*)?\$/;

/**
 * The text a value takes where the `{{$name}}` token at `offset` stands in
 * `sql`: quote-doubled inside a single-quoted literal or a double-quoted
 * identifier, verbatim everywhere the SQL is code, and a refusal where the
 * position cannot hold the value exactly.
 *
 * @example
 * sqlValueAt("select '{{$v}}'", 8, "O'Brien"); // → { ok: true, text: "O''Brien" }
 * sqlValueAt("select E'{{$v}}'", 9, "a\\b"); // → { ok: true, text: "a\\\\b" }
 * sqlValueAt("select {{$v}}", 7, "O'Brien"); // → { ok: true, text: "O'Brien" }
 * sqlValueAt("select $${{$v}}$$", 10, "a$$b"); // → { ok: false, reason: "…$$…" }
 */
export function sqlValueAt(
  sql: string,
  offset: number,
  value: string,
): SqlSubstitution {
  if (value.includes("\u0000")) return { ok: false, reason: NUL_REFUSAL };
  const span = spanAt(spansOf(sql), offset);
  if (span === undefined) return { ok: true, text: value };
  if (span.region === "string")
    return { ok: true, text: value.replaceAll("'", "''") };
  if (span.region === "escape-string")
    return { ok: true, text: escapeStringValue(value) };
  if (span.region === "identifier") return identifierValue(value);
  if (span.close === undefined || !value.includes(span.close))
    return { ok: true, text: value };
  return { ok: false, reason: refusal(span) };
}

/**
 * The engine reads a NUL as the statement's end, so any value holding one
 * would silently truncate the SQL around it.
 */
const NUL_REFUSAL =
  "holds a NUL character, which the SQL engine reads as the end of the statement";

/** A double-quoted identifier doubles its own quotes; an empty one names nothing. */
function identifierValue(value: string): SqlSubstitution {
  if (value === "")
    return {
      ok: false,
      reason:
        "inside a double-quoted identifier, which an empty value leaves unnamed",
    };
  return { ok: true, text: value.replaceAll('"', '""') };
}

/**
 * Inside `E'…'` a backslash starts an escape, so the value doubles its own
 * backslashes and its quotes: without it `a\` and `a\'; drop` would escape the
 * string's closing quote. DuckDB 1.4.3 reads `\\` as one backslash and `''` as
 * one quote there.
 */
function escapeStringValue(value: string): string {
  return value.replace(/[\\']/g, (char) => (char === "\\" ? "\\\\" : "''"));
}

/** Why a region's closing text in the value would end it early. */
function refusal(span: SqlRegionSpan): string {
  const close = span.close ?? "";
  if (span.region === "line-comment")
    return `inside a line comment, which the value's newline ends — write the value in a single-quoted string or outside one`;
  if (span.region === "block-comment")
    return `inside a block comment, which the value's "${close}" ends — write the value in a single-quoted string or outside one`;
  return `inside a ${close}-quoted string, whose closing ${close} the value contains — write the value in a single-quoted string or outside one`;
}

/** The region covering `offset`, or undefined where the SQL is code. */
function spanAt(
  spans: readonly SqlRegionSpan[],
  offset: number,
): SqlRegionSpan | undefined {
  return spans.find((span) => span.start <= offset && offset < span.end);
}

/** Every quoted or commented region of a statement, in order. */
function spansOf(sql: string): SqlRegionSpan[] {
  const spans: SqlRegionSpan[] = [];
  let index = 0;
  while (index < sql.length) {
    const span = spanFrom(sql, index);
    if (span === undefined) {
      index += 1;
      continue;
    }
    spans.push(span);
    index = span.end;
  }
  return spans;
}

/** The region opening at `start`, or undefined when code starts there. */
function spanFrom(sql: string, start: number): SqlRegionSpan | undefined {
  const char = sql[start];
  if (char === "'")
    return quoted(
      sql,
      start,
      "'",
      opensEscapeString(sql, start) ? "escape-string" : "string",
    );
  if (char === '"') return quoted(sql, start, '"', "identifier");
  if (char === "-" && sql[start + 1] === "-")
    return {
      region: "line-comment",
      start,
      end: lineCommentEnd(sql, start),
      close: "\n",
    };
  if (char === "/" && sql[start + 1] === "*")
    return {
      region: "block-comment",
      start,
      end: blockCommentEnd(sql, start),
      close: "*/",
    };
  if (char === "$") return dollarQuoted(sql, start);
  return undefined;
}

/** A character that can continue an identifier or a type name. */
const WORD_CHARACTER = /[\p{L}\p{N}_$]/u;

/**
 * Whether the quote at `start` opens DuckDB's `E'…'` escape string. The `E`
 * must be a token of its own and adjacent to the quote: `name'…'` and
 * `aE'…'` are typed literals, `EE'…'` a type name, and `E '…'` two tokens —
 * all measured against DuckDB 1.4.3.
 */
function opensEscapeString(sql: string, start: number): boolean {
  const prefix = sql[start - 1];
  if (prefix !== "e" && prefix !== "E") return false;
  return !WORD_CHARACTER.test(sql[start - 2] ?? "");
}

/**
 * A quoted region, doubling `quote` inside it as SQL does. An escape string
 * also takes the character after a backslash as its own, so an escaped quote
 * never closes it. An unterminated quote runs to the end of the statement:
 * DuckDB refuses it, and the token inside it is still the literal the author
 * opened.
 */
function quoted(
  sql: string,
  start: number,
  quote: "'" | '"',
  region: "string" | "escape-string" | "identifier",
): SqlRegionSpan {
  let index = start + 1;
  while (index < sql.length) {
    if (region === "escape-string" && sql[index] === "\\") {
      index += 2;
      continue;
    }
    if (sql[index] !== quote) {
      index += 1;
      continue;
    }
    if (sql[index + 1] === quote) {
      index += 2;
      continue;
    }
    return { region, start, end: index + 1 };
  }
  return { region, start, end: sql.length };
}

/**
 * A dollar-quoted string, `$$…$$` or `$tag$…$tag$`. A lone `$` — a parameter,
 * or a column someone named `$` — opens nothing.
 */
function dollarQuoted(sql: string, start: number): SqlRegionSpan | undefined {
  const tag = DOLLAR_TAG.exec(sql.slice(start))?.[0];
  if (tag === undefined) return undefined;
  const close = sql.indexOf(tag, start + tag.length);
  return {
    region: "dollar",
    start,
    end: close === -1 ? sql.length : close + tag.length,
    close: tag,
  };
}

function lineCommentEnd(sql: string, start: number): number {
  const newline = sql.indexOf("\n", start + 2);
  return newline === -1 ? sql.length : newline + 1;
}

function blockCommentEnd(sql: string, start: number): number {
  const close = sql.indexOf("*/", start + 2);
  return close === -1 ? sql.length : close + 2;
}
