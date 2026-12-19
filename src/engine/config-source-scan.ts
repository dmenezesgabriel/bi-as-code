/** Where one top-level property's initializer sits in a config source. */
export interface PropertySpan {
  readonly key: string;
  readonly start: number;
  readonly valueStart: number;
  readonly valueEnd: number;
  readonly hasComma: boolean;
}

/** The default-exported object literal and its top-level properties. */
export interface ObjectSpan {
  readonly open: number;
  readonly close: number;
  readonly properties: readonly PropertySpan[];
}

interface ScannedExpression {
  readonly valueEnd: number;
  readonly stopIndex: number;
}

interface PropertyKey {
  readonly name: string;
  readonly end: number;
}

interface ScanState {
  readonly index: number;
  readonly depth: number;
  readonly valueEnd: number;
}

interface ScanStep {
  readonly done: boolean;
  readonly state: ScanState;
  readonly result?: ScannedExpression;
}

type DelimiterKind = "string" | "open" | "close" | "stop" | "invalid" | "plain";

const IDENTIFIER_START = /[A-Za-z_$]/;
const IDENTIFIER_PART = /[A-Za-z0-9_$]/;

/**
 * Finds the default-exported object literal of a config source and the
 * source spans of its top-level properties, skipping comments and strings.
 * Returns undefined when the default export is not a direct object literal
 * (or parentheses/satisfies/as wrappers around one) or the source is not
 * closed.
 *
 * @example
 * findDefaultExportObject('export default { theme: "dark" };')?.properties[0]?.key;
 * // → "theme"
 */
export function findDefaultExportObject(
  source: string,
): ObjectSpan | undefined {
  const from = findDefaultExportEnd(source);
  if (from === undefined) return undefined;
  const open = skipToObjectOpen(source, from);
  if (open === undefined) return undefined;
  return readObjectSpan(source, open);
}

function findDefaultExportEnd(source: string): number | undefined {
  let index = 0;
  while (index < source.length) {
    index = skipTrivia(source, index);
    if (index >= source.length) return undefined;
    const char = source[index]!;
    if (char === '"' || char === "'") {
      index = skipString(source, index);
      continue;
    }
    if (char === "`") {
      index = skipTemplate(source, index);
      continue;
    }
    if (!IDENTIFIER_START.test(char)) {
      index++;
      continue;
    }
    const end = readIdentifierEnd(source, index);
    if (source.slice(index, end) !== "export") {
      index = end;
      continue;
    }
    const next = skipTrivia(source, end);
    const afterDefault = next + "default".length;
    if (
      source.startsWith("default", next) &&
      !IDENTIFIER_PART.test(source[afterDefault] ?? "")
    ) {
      return afterDefault;
    }
    index = end;
  }
  return undefined;
}

function skipToObjectOpen(source: string, from: number): number | undefined {
  let index = skipTrivia(source, from);
  while (source[index] === "(") {
    index = skipTrivia(source, index + 1);
  }
  return source[index] === "{" ? index : undefined;
}

function readObjectSpan(source: string, open: number): ObjectSpan | undefined {
  const properties: PropertySpan[] = [];
  let index = open + 1;
  while (index <= source.length) {
    index = skipTrivia(source, index);
    if (index >= source.length) return undefined;
    if (source[index] === "}") return { open, close: index, properties };
    if (source[index] === ",") {
      index++;
      continue;
    }
    const next = readProperty(source, index, properties);
    if (next === undefined) return undefined;
    index = next;
  }
  return undefined;
}

function readProperty(
  source: string,
  start: number,
  properties: PropertySpan[],
): number | undefined {
  if (source.startsWith("...", start)) return skipMember(source, start + 3);
  const key = readPropertyKey(source, start);
  if (key === undefined) return undefined;
  const colon = skipTrivia(source, key.end);
  if (source[colon] !== ":") return skipMember(source, colon);
  const valueStart = skipTrivia(source, colon + 1);
  const scanned = scanExpression(source, valueStart);
  if (scanned === undefined) return undefined;
  return recordProperty(source, properties, {
    key: key.name,
    start,
    valueStart,
    valueEnd: scanned.valueEnd,
    stopIndex: scanned.stopIndex,
  });
}

function recordProperty(
  source: string,
  properties: PropertySpan[],
  span: {
    key: string;
    start: number;
    valueStart: number;
    valueEnd: number;
    stopIndex: number;
  },
): number | undefined {
  const index = skipTrivia(source, span.stopIndex);
  const hasComma = source[index] === ",";
  if (!hasComma && source[index] !== "}") return undefined;
  properties.push({
    key: span.key,
    start: span.start,
    valueStart: span.valueStart,
    valueEnd: span.valueEnd,
    hasComma,
  });
  return hasComma ? index + 1 : index;
}

function skipMember(source: string, from: number): number | undefined {
  const scanned = scanExpression(source, skipTrivia(source, from));
  return scanned?.stopIndex;
}

function readPropertyKey(
  source: string,
  start: number,
): PropertyKey | undefined {
  const char = source[start];
  if (char === undefined) return undefined;
  if (char === '"' || char === "'") {
    const end = skipString(source, start);
    if (source[end - 1] !== char) return undefined;
    const name = decodeStringLiteral(source.slice(start, end));
    return name === undefined ? undefined : { name, end };
  }
  if (!IDENTIFIER_START.test(char)) return undefined;
  const end = readIdentifierEnd(source, start);
  return { name: source.slice(start, end), end };
}

function decodeStringLiteral(raw: string): string | undefined {
  let out = "";
  for (let index = 1; index < raw.length - 1; index++) {
    const char = raw[index]!;
    if (char !== "\\") {
      out += char;
      continue;
    }
    index++;
    const escaped = raw[index];
    if (escaped === undefined) return undefined;
    out += decodeEscape(raw, escaped, index);
    if (escaped === "u") index += 4;
    else if (escaped === "x") index += 2;
  }
  return out;
}

function decodeEscape(raw: string, escaped: string, at: number): string {
  if (escaped === "n") return "\n";
  if (escaped === "t") return "\t";
  if (escaped === "r") return "\r";
  if (escaped === "u")
    return String.fromCharCode(parseInt(raw.slice(at + 1, at + 5), 16) || 0);
  if (escaped === "x")
    return String.fromCharCode(parseInt(raw.slice(at + 1, at + 3), 16) || 0);
  if (escaped === "\n") return "";
  if (escaped === "\r") return raw[at + 1] === "\n" ? "" : "\r";
  return escaped;
}

function scanExpression(
  source: string,
  start: number,
): ScannedExpression | undefined {
  let state: ScanState = { index: start, depth: 0, valueEnd: start };
  while (state.index < source.length) {
    const step = scanStep(source, state, start);
    if (step.done) return step.result;
    state = step.state;
  }
  return finishScan(state, start);
}

function finishScan(
  state: ScanState,
  start: number,
): ScannedExpression | undefined {
  if (state.depth !== 0 || state.valueEnd <= start) return undefined;
  return { valueEnd: state.valueEnd, stopIndex: state.index };
}

function scanStep(source: string, state: ScanState, start: number): ScanStep {
  const index = skipValueTrivia(source, state.index);
  if (index >= source.length) {
    return { done: true, state, result: finishScan(state, start) };
  }
  const kind = delimiterKind(source[index]!, state.depth);
  return applyScanKind(source, { ...state, index }, kind, start);
}

function applyScanKind(
  source: string,
  state: ScanState,
  kind: DelimiterKind,
  start: number,
): ScanStep {
  if (kind === "stop") return stopScan(state, start);
  if (kind === "invalid") return { done: true, state };
  if (kind === "string") return stringScan(source, state);
  if (kind === "open") return depthScan(state, 1);
  if (kind === "close") return depthScan(state, -1);
  return plainScan(state);
}

function stopScan(state: ScanState, start: number): ScanStep {
  if (state.valueEnd <= start) return { done: true, state };
  return {
    done: true,
    state,
    result: { valueEnd: state.valueEnd, stopIndex: state.index },
  };
}

function stringScan(source: string, state: ScanState): ScanStep {
  const index = skipValueString(source, state.index);
  return { done: false, state: { ...state, index, valueEnd: index } };
}

function depthScan(state: ScanState, delta: number): ScanStep {
  const index = state.index + 1;
  return {
    done: false,
    state: { ...state, index, depth: state.depth + delta, valueEnd: index },
  };
}

function plainScan(state: ScanState): ScanStep {
  const index = state.index + 1;
  return { done: false, state: { ...state, index, valueEnd: index } };
}

function delimiterKind(char: string, depth: number): DelimiterKind {
  if (char === '"' || char === "'" || char === "`") return "string";
  if (char === "(" || char === "[" || char === "{") return "open";
  if (char === ")" || char === "]") return depth === 0 ? "invalid" : "close";
  if (char === "}") return depth === 0 ? "stop" : "close";
  if (char === "," && depth === 0) return "stop";
  return "plain";
}

function skipValueString(source: string, index: number): number {
  return source[index] === "`"
    ? skipTemplate(source, index)
    : skipString(source, index);
}

function skipValueTrivia(source: string, index: number): number {
  const char = source[index];
  if (char !== undefined && /\s/.test(char)) return skipTrivia(source, index);
  if (
    char === "/" &&
    (source[index + 1] === "/" || source[index + 1] === "*")
  ) {
    return skipTrivia(source, index);
  }
  return index;
}

function skipTrivia(source: string, index: number): number {
  let current = index;
  while (current < source.length) {
    const char = source[current]!;
    if (/\s/.test(char)) {
      current++;
      continue;
    }
    if (char === "/" && source[current + 1] === "/") {
      current = skipLineComment(source, current + 2);
      continue;
    }
    if (char === "/" && source[current + 1] === "*") {
      current = skipBlockComment(source, current + 2);
      continue;
    }
    break;
  }
  return current;
}

function skipLineComment(source: string, from: number): number {
  const newline = source.indexOf("\n", from);
  return newline === -1 ? source.length : newline + 1;
}

function skipBlockComment(source: string, from: number): number {
  const end = source.indexOf("*/", from);
  return end === -1 ? source.length : end + 2;
}

function skipString(source: string, start: number): number {
  const quote = source[start]!;
  let index = start + 1;
  while (index < source.length) {
    const char = source[index]!;
    if (char === "\\") {
      index += 2;
      continue;
    }
    if (char === quote) return index + 1;
    index++;
  }
  return source.length;
}

function skipTemplate(source: string, start: number): number {
  let index = start + 1;
  while (index < source.length) {
    const char = source[index]!;
    if (char === "\\") {
      index += 2;
      continue;
    }
    if (char === "`") return index + 1;
    if (char === "$" && source[index + 1] === "{") {
      index = skipTemplateExpression(source, index + 2);
      continue;
    }
    index++;
  }
  return source.length;
}

function skipTemplateExpression(source: string, from: number): number {
  let depth = 1;
  let index = from;
  while (index < source.length) {
    const char = source[index]!;
    if (char === '"' || char === "'") {
      index = skipString(source, index);
      continue;
    }
    if (char === "`") {
      index = skipTemplate(source, index);
      continue;
    }
    if (
      char === "/" &&
      (source[index + 1] === "/" || source[index + 1] === "*")
    ) {
      index = skipTrivia(source, index);
      continue;
    }
    if (char === "{") depth++;
    if (char === "}") {
      depth--;
      if (depth === 0) return index + 1;
    }
    index++;
  }
  return source.length;
}

function readIdentifierEnd(source: string, start: number): number {
  let index = start + 1;
  while (index < source.length && IDENTIFIER_PART.test(source[index]!)) {
    index++;
  }
  return index;
}
