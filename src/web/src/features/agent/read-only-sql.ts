interface SqlWord {
  readonly word: string;
  readonly depth: number;
}

interface SqlScan {
  readonly words: readonly SqlWord[];
  readonly firstSemicolon: number | null;
  readonly contentAfterFirstSemicolon: boolean;
}

const READ_ONLY_KEYWORDS = new Set(["select", "with"]);

const WRITE_KEYWORDS = new Set([
  "insert",
  "update",
  "delete",
  "drop",
  "create",
  "alter",
  "replace",
  "truncate",
  "attach",
  "detach",
  "copy",
  "pragma",
  "set",
  "call",
  "install",
  "load",
  "export",
  "import",
  "grant",
  "revoke",
  "vacuum",
  "checkpoint",
  "reset",
  "prepare",
  "execute",
  "deallocate",
  "merge",
  "upsert",
]);

/**
 * Accepts one read-only `SELECT` or `WITH … SELECT` statement and returns it
 * without trailing semicolons. Refuses empty, non-`SELECT`/`WITH`, writing
 * `WITH` bodies and multiple statements, naming the offending SQL.
 *
 * @example
 * singleReadOnlyStatement("select 1;"); // → "select 1"
 */
export function singleReadOnlyStatement(sql: string): string {
  const scan = scanSql(sql);
  const first = scan.words[0];
  if (scan.contentAfterFirstSemicolon)
    throw refuse(sql, `more than one statement in ${JSON.stringify(sql)}`);
  if (first === undefined || first.depth !== 0) throw refuse(sql);
  if (!READ_ONLY_KEYWORDS.has(first.word)) throw refuse(sql);
  if (first.word === "with") assertWithMainSelect(scan.words, sql);
  return statementBeforeSemicolon(sql, scan.firstSemicolon);
}

function assertWithMainSelect(words: readonly SqlWord[], sql: string): void {
  const topLevel = words.slice(1).filter((word) => word.depth === 0);
  if (topLevel.some((word) => WRITE_KEYWORDS.has(word.word))) throw refuse(sql);
  if (!topLevel.some((word) => word.word === "select")) throw refuse(sql);
}

function statementBeforeSemicolon(
  sql: string,
  semicolonIndex: number | null,
): string {
  const statement =
    semicolonIndex === null ? sql : sql.slice(0, semicolonIndex);
  return statement.trim();
}

function refuse(sql: string, detail?: string): Error {
  const ending =
    detail === undefined ? `got ${JSON.stringify(sql)}` : `got ${detail}`;
  return new Error(
    `Refusing to run SQL: expected a single read-only SELECT or WITH statement, ${ending}`,
  );
}

function scanSql(sql: string): SqlScan {
  let words: SqlWord[] = [];
  let i = 0;
  let depth = 0;
  let firstSemicolon: number | null = null;
  let contentAfterFirstSemicolon = false;
  while (i < sql.length) {
    const skipped = skipTrivia(sql, i);
    if (skipped !== null) {
      i = skipped;
      continue;
    }
    if (sql[i] === ";") {
      if (firstSemicolon === null) firstSemicolon = i;
      i++;
      continue;
    }
    if (firstSemicolon !== null) contentAfterFirstSemicolon = true;
    const token = readToken(sql, i, depth);
    if (token.word !== undefined) words = [...words, token.word];
    depth = token.depth;
    i = token.next;
  }
  return { words, firstSemicolon, contentAfterFirstSemicolon };
}

function skipTrivia(sql: string, i: number): number | null {
  if (isWhitespace(sql[i]!)) return i + 1;
  if (startsLineComment(sql, i)) return lineCommentEnd(sql, i);
  if (startsBlockComment(sql, i)) return blockCommentEnd(sql, i);
  return null;
}

interface LexedToken {
  readonly word: SqlWord | undefined;
  readonly depth: number;
  readonly next: number;
}

function readToken(sql: string, start: number, depth: number): LexedToken {
  const char = sql[start]!;
  if (isQuote(char)) {
    return { word: undefined, depth, next: quotedEnd(sql, start, char) };
  }
  if (char === "$") {
    const dollar = dollarQuoteEnd(sql, start);
    if (dollar !== null) return { word: undefined, depth, next: dollar };
  }
  if (char === "(")
    return { word: undefined, depth: depth + 1, next: start + 1 };
  if (char === ")")
    return { word: undefined, depth: Math.max(0, depth - 1), next: start + 1 };
  if (isWordStart(char)) return readWord(sql, start, depth);
  return { word: undefined, depth, next: start + 1 };
}

function readWord(sql: string, start: number, depth: number): LexedToken {
  let end = start + 1;
  while (end < sql.length && isWordChar(sql[end]!)) end++;
  return {
    word: { word: sql.slice(start, end).toLowerCase(), depth },
    depth,
    next: end,
  };
}

function isWhitespace(char: string): boolean {
  return /\s/.test(char);
}

function startsLineComment(sql: string, i: number): boolean {
  return sql[i] === "-" && sql[i + 1] === "-";
}

function lineCommentEnd(sql: string, i: number): number {
  const newline = sql.indexOf("\n", i + 2);
  return newline === -1 ? sql.length : newline + 1;
}

function startsBlockComment(sql: string, i: number): boolean {
  return sql[i] === "/" && sql[i + 1] === "*";
}

function blockCommentEnd(sql: string, i: number): number {
  const close = sql.indexOf("*/", i + 2);
  return close === -1 ? sql.length : close + 2;
}

function isQuote(char: string): boolean {
  return char === "'" || char === '"' || char === "`";
}

function quotedEnd(sql: string, start: number, quote: string): number {
  let i = start + 1;
  while (i < sql.length) {
    if (sql[i] !== quote) {
      i++;
      continue;
    }
    if (sql[i + 1] === quote) {
      i += 2;
      continue;
    }
    return i + 1;
  }
  return sql.length;
}

function dollarQuoteEnd(sql: string, start: number): number | null {
  const match = /^\$([A-Za-z_]\w*)?\$/.exec(sql.slice(start));
  if (match === null) return null;
  const tag = match[0];
  const close = sql.indexOf(tag, start + tag.length);
  return close === -1 ? sql.length : close + tag.length;
}

function isWordStart(char: string): boolean {
  return /[A-Za-z_]/.test(char);
}

function isWordChar(char: string): boolean {
  return /[\w$]/.test(char);
}
