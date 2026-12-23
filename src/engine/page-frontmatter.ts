import { readFileSync } from "node:fs";
import { VFile } from "vfile";
import { matter } from "vfile-matter";
import type { PageFrontmatter } from "./types.js";

/**
 * Reads a page's YAML front-matter from disk without compiling the page —
 * the manifest builder's view of the page. `displayPath` (the
 * project-relative `pages/...` path) names the file in errors so discovery
 * failures read like compile failures. A file with no front-matter yields
 * `{}`; malformed YAML throws naming the file, line and column.
 *
 * @example
 * readPageFrontmatter("/site/pages/a.md", "pages/a.md");
 * // → { title: "A", sidebar_position: 1 }
 */
export function readPageFrontmatter(
  absolutePath: string,
  displayPath: string,
): PageFrontmatter {
  return splitFrontmatter(readFileSync(absolutePath, "utf-8"), displayPath)
    .frontmatter;
}

/**
 * A markdown file's parsed front matter and its body, front matter stripped
 * with the body still on the lines its author sees — what a component's
 * include stage splices, and what its front matter already declared.
 *
 * @example
 * splitFrontmatter("---\ndescription: A KPI\n---\nBody.\n", "components/KpiCard.md");
 * // → { frontmatter: { description: "A KPI" }, body: "\n\n\nBody.\n" }
 */
export function splitFrontmatter(
  text: string,
  displayPath: string,
): { frontmatter: PageFrontmatter; body: string } {
  const file = locatedPageFile(text, displayPath);
  return { frontmatter: pageFrontmatter(file), body: String(file.value) };
}

/** The positioned file, a YAML syntax error reported in the file rather than the block. */
function locatedPageFile(text: string, displayPath: string): VFile {
  try {
    return positionedPageFile(text, displayPath);
  } catch (error) {
    throw locatedFrontmatterError(error, displayPath);
  }
}

/** The syntax error carries `id`/`loc` so an error catalog can report its file and position. */
function locatedFrontmatterError(error: unknown, displayPath: string): Error {
  const message = `Invalid front-matter in ${frontmatterErrorText(error, displayPath)}`;
  const located = Object.assign(new Error(message), { id: displayPath });
  if (error instanceof FrontmatterSyntaxError) {
    Object.assign(located, {
      loc: { file: displayPath, line: error.line, column: error.column },
    });
  }
  return located;
}

function frontmatterErrorText(error: unknown, displayPath: string): string {
  if (error instanceof FrontmatterSyntaxError) {
    return `${displayPath}:${error.line}:${error.column}: ${error.message}`;
  }
  return `${displayPath}: ${error instanceof Error ? error.message : String(error)}`;
}

/**
 * A YAML syntax error in a page's front-matter, positioned in the page file
 * rather than in the YAML block, so it reads like a page-body compile error.
 */
class FrontmatterSyntaxError extends Error {
  constructor(
    message: string,
    readonly line: number,
    readonly column: number,
  ) {
    super(message);
    this.name = "FrontmatterSyntaxError";
  }
}

/**
 * Splits and parses a page's YAML front-matter into `file.data.matter`
 * (vfile-matter's `matter`), rethrowing a YAML syntax error as a
 * {@link FrontmatterSyntaxError} at its line and column in the file.
 *
 * @example
 * parseFrontmatterBlock(new VFile("---\ntitle: a: b\n---\n"));
 * // throws FrontmatterSyntaxError { line: 2, column: 8 }
 */
export function parseFrontmatterBlock(
  file: VFile,
  options?: { strip?: boolean },
): void {
  try {
    matter(file, options);
  } catch (error) {
    throw fileTrueSyntaxError(error);
  }
}

/**
 * A page as a VFile with its front-matter parsed into `data.matter` and
 * stripped from the body. Stripping would shift every position a parse of
 * the body reports up by the block's height; blank lines put the body back
 * on its own lines of the file, so an error names the line its author sees.
 *
 * @example
 * String(positionedPageFile("---\ntitle: T\n---\n# Hi\n", "pages/a.md").value);
 * // → "\n\n\n# Hi\n"
 */
export function positionedPageFile(markdown: string, filePath: string): VFile {
  const file = new VFile({ path: filePath, value: markdown });
  parseFrontmatterBlock(file, { strip: true });
  const body = String(file.value);
  file.value = "\n".repeat(lineBreaks(markdown) - lineBreaks(body)) + body;
  return file;
}

function lineBreaks(text: string): number {
  return text.split("\n").length - 1;
}

// yaml's YAMLParseError (vfile-matter's parser) carries `linePos`, 1-based
// and counted from the start of the YAML block. vfile-matter matches the
// opening fence with `^---(?:\r?\n|\r)`, so the block starts on file line 2.
function fileTrueSyntaxError(error: unknown): unknown {
  if (!(error instanceof Error)) return error;
  const { linePos } = error as {
    linePos?: [{ line?: unknown; col?: unknown }];
  };
  const start = linePos?.[0];
  if (typeof start?.line !== "number" || typeof start.col !== "number") {
    return error;
  }
  // The block-relative " at line N, column M" would contradict the file
  // position; the snippet and caret after it hold for the file too.
  const message = error.message.replace(/ at line \d+, column \d+(?=:)/, "");
  return new FrontmatterSyntaxError(message, start.line + 1, start.col);
}

/**
 * Validates a VFile's parsed `data.matter` is a YAML mapping — front-matter
 * written as a scalar or array is an author error worth failing loudly on.
 *
 * @example
 * matter(vfile, { strip: true });
 * const fm = pageFrontmatter(vfile); // throws if fm was `- a\n- b`
 */
export function pageFrontmatter(file: VFile): PageFrontmatter {
  const parsed: unknown = file.data.matter;
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(
      `Invalid front-matter in ${file.path}: expected a YAML mapping, got ${
        Array.isArray(parsed) ? "an array" : typeof parsed
      }`,
    );
  }
  return parsed as PageFrontmatter;
}
