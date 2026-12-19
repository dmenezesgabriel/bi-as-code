import { randomUUID } from "node:crypto";
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import type { AgentConfigTheme } from "../contract/agent.js";
import { loadBiacConfigFile } from "./biac-config.js";
import {
  findDefaultExportObject,
  type ObjectSpan,
  type PropertySpan,
} from "./config-source-scan.js";
import type { BrandTheme, ProjectConfig } from "./types.js";

/** The validated `theme` and `brand` values a config rewrite writes. */
export interface ConfigThemeWrite {
  readonly theme?: AgentConfigTheme;
  readonly brand?: BrandTheme;
}

/**
 * Rewrites only the `theme` and `brand` initializer spans of a
 * `biac.config.ts` source (or inserts a missing property), preserving every
 * other byte: comments, strings, unrelated keys and trailing commas.
 *
 * @example
 * rewriteConfigSource('export default { theme: "light" };', { theme: "dark" });
 * // → 'export default { theme: "dark" };'
 */
export function rewriteConfigSource(
  source: string,
  write: ConfigThemeWrite,
): string {
  const entries = themeWriteEntries(write);
  if (entries.length === 0) return source;
  const requested = entries.map(([key]) => key);
  return entries.reduce(
    (next, [key, literal]) => rewriteProperty(next, key, literal, requested),
    source,
  );
}

/**
 * Refuses early, naming the requested properties, when `configFile` is
 * missing or its default export is not an object literal, so a caller never
 * loads a config it cannot rewrite.
 *
 * @example
 * await assertConfigWritable("/site/biac.config.ts", ["theme"]);
 */
export async function assertConfigWritable(
  configFile: string,
  requested: readonly string[],
): Promise<void> {
  const source = await readConfigSource(configFile, requested);
  assertObjectLiteral(source, requested);
}

/**
 * Atomically replaces `configFile` with its rewritten source after the
 * edited text loads through the project config validator.
 *
 * @example
 * await writeThemeToConfig("/site/biac.config.ts", { theme: "dark" });
 */
export async function writeThemeToConfig(
  configFile: string,
  write: ConfigThemeWrite,
): Promise<ProjectConfig> {
  const requested = themeWriteEntries(write).map(([key]) => key);
  if (requested.length === 0) {
    throw new Error(
      "write_theme_to_config: expected at least one of theme, brand",
    );
  }
  const source = await readConfigSource(configFile, requested);
  const nextSource = rewriteConfigSource(source, write);
  return validateAndReplace(configFile, nextSource);
}

function themeWriteEntries(write: ConfigThemeWrite): [string, string][] {
  const entries: [string, string][] = [];
  if (write.theme !== undefined)
    entries.push(["theme", JSON.stringify(write.theme)]);
  if (write.brand !== undefined) {
    entries.push(["brand", JSON.stringify(write.brand)]);
  }
  return entries;
}

async function readConfigSource(
  configFile: string,
  requested: readonly string[],
): Promise<string> {
  try {
    return await readFile(configFile, "utf8");
  } catch (error) {
    if (isEnoent(error)) throw refuse(requested, "file not found");
    throw error;
  }
}

function isEnoent(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === "ENOENT"
  );
}

async function validateAndReplace(
  configFile: string,
  nextSource: string,
): Promise<ProjectConfig> {
  const root = dirname(configFile);
  const temp = join(root, `.${basename(configFile)}.${randomUUID()}.tmp.ts`);
  await writeFile(temp, nextSource);
  try {
    const config = await loadBiacConfigFile(temp, root);
    await rename(temp, configFile);
    return config;
  } catch (error) {
    await rm(temp, { force: true });
    throw translateTempError(error, temp, configFile);
  }
}

function translateTempError(
  error: unknown,
  temp: string,
  configFile: string,
): unknown {
  if (!(error instanceof Error)) return error;
  const message = error.message.replaceAll(
    basename(temp),
    basename(configFile),
  );
  if (message === error.message) return error;
  return Object.assign(new Error(message), {
    id: configFile,
    ...locatedFile(error, configFile),
  });
}

function locatedFile(error: Error, configFile: string): object {
  const loc = (
    error as { loc?: { file?: string; line?: number; column?: number } }
  ).loc;
  if (!loc) return {};
  return { loc: { file: configFile, line: loc.line, column: loc.column } };
}

function assertObjectLiteral(
  source: string,
  requested: readonly string[],
): void {
  if (findDefaultExportObject(source) === undefined) {
    throw refuse(requested, "expected a default-exported object literal");
  }
}

function rewriteProperty(
  source: string,
  key: string,
  literal: string,
  requested: readonly string[],
): string {
  const object = findDefaultExportObject(source);
  if (object === undefined) {
    throw refuse(requested, "expected a default-exported object literal");
  }
  const existing = lastProperty(object.properties, key);
  if (existing !== undefined) {
    return (
      source.slice(0, existing.valueStart) +
      literal +
      source.slice(existing.valueEnd)
    );
  }
  return insertProperty(source, object, key, literal);
}

function lastProperty(
  properties: readonly PropertySpan[],
  key: string,
): PropertySpan | undefined {
  let found: PropertySpan | undefined;
  for (const property of properties) {
    if (property.key === key) found = property;
  }
  return found;
}

function refuse(requested: readonly string[], reason: string): Error {
  return new Error(
    `write_theme_to_config: cannot edit ${requested.join(", ")} in biac.config.ts — ${reason}`,
  );
}

function insertProperty(
  source: string,
  object: ObjectSpan,
  key: string,
  literal: string,
): string {
  if (closeOnOwnLine(source, object.close)) {
    return insertMultiline(source, object, key, literal);
  }
  return insertInline(source, object, key, literal);
}

function closeOnOwnLine(source: string, close: number): boolean {
  const lineStart = source.lastIndexOf("\n", close - 1) + 1;
  if (lineStart === 0) return false;
  return /^[ \t]*$/.test(source.slice(lineStart, close));
}

function insertMultiline(
  source: string,
  object: ObjectSpan,
  key: string,
  literal: string,
): string {
  const closeLineStart = source.lastIndexOf("\n", object.close - 1) + 1;
  const closeIndent = source.slice(closeLineStart, object.close);
  const last = object.properties.at(-1);
  const indent = propertyIndent(source, last, closeIndent);
  let working = source;
  let insertPos = closeLineStart;
  if (last !== undefined && !last.hasComma) {
    working =
      working.slice(0, last.valueEnd) + "," + working.slice(last.valueEnd);
    if (insertPos > last.valueEnd) insertPos++;
  }
  const comma = last?.hasComma ? "," : "";
  const entry = `${indent}${key}: ${literal}${comma}\n`;
  return working.slice(0, insertPos) + entry + working.slice(insertPos);
}

function propertyIndent(
  source: string,
  last: PropertySpan | undefined,
  closeIndent: string,
): string {
  if (last === undefined) return `${closeIndent}  `;
  const lineStart = source.lastIndexOf("\n", last.start - 1) + 1;
  const leading = source.slice(lineStart, last.start);
  return /^[ \t]*$/.test(leading) ? leading : `${closeIndent}  `;
}

function insertInline(
  source: string,
  object: ObjectSpan,
  key: string,
  literal: string,
): string {
  const last = object.properties.at(-1);
  if (last === undefined) {
    return (
      source.slice(0, object.open + 1) +
      ` ${key}: ${literal} ` +
      source.slice(object.open + 1)
    );
  }
  const insertPos = lineContentEnd(source, object.close, last.valueEnd);
  const prefix = last.hasComma ? " " : ", ";
  return (
    source.slice(0, insertPos) +
    `${prefix}${key}: ${literal}` +
    source.slice(insertPos)
  );
}

function lineContentEnd(source: string, close: number, floor: number): number {
  let index = close;
  while (index > floor && /\s/.test(source[index - 1]!)) index--;
  return index;
}
