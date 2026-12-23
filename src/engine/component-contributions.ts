import { PAGE_COMPONENT_TAGS } from "../contract/page-tags.js";
import { didYouMean } from "./closest-key.js";
import {
  componentAttributes,
  type ComponentAttributes,
} from "./component-attribute-schema.js";
import { splitFrontmatter } from "./page-frontmatter.js";
import { projectFileError } from "./project-file-error.js";
import type { ComponentFiles } from "./types.js";

/** One page tag a project's `components/` directory contributes. */
export interface ComponentContribution {
  readonly kind: "page-tag";
  /** The tag a page writes: `KpiCard` from `components/KpiCard.md`. */
  readonly name: string;
  /** Project-relative file, e.g. "components/KpiCard.md". */
  readonly file: string;
  readonly description?: string;
  readonly attributes: ComponentAttributes;
}

/** A contribution with the body its call sites are expanded from. */
export interface ComponentSource extends ComponentContribution {
  /** The file's text after its front matter, still on the lines the author sees. */
  readonly body: string;
}

/** Every front-matter key a component may declare. */
const FRONTMATTER_KEYS = ["description", "attributes"] as const;

// PascalCase separates a project tag from an HTML element at one glance, and
// the unknown-tag check leans on that one case test.
const COMPONENT_NAME = /^[A-Z][A-Za-z0-9]*$/;

/**
 * Every component a project contributes as a page tag, in name order. A
 * component file is its registration: nothing else declares one, and every
 * rule a tag must satisfy fails here, at the file, before a page uses it.
 *
 * @example
 * await componentContributions(diskComponentFiles("/site"));
 * // → [{ kind: "page-tag", name: "KpiCard", file: "components/KpiCard.md", attributes: {} }]
 */
export async function componentContributions(
  files: ComponentFiles,
): Promise<ComponentContribution[]> {
  return (await componentSources(files)).map(published);
}

/**
 * Every component a project contributes, each with the body its call sites
 * are expanded from — one read and one front-matter parse per file, whether a
 * page is asking what a tag declares or splicing what it contains.
 *
 * @example
 * const [card] = await componentSources(diskComponentFiles("/site"));
 * card.body; // "## {{$title}}\n…"
 */
export async function componentSources(
  files: ComponentFiles,
): Promise<ComponentSource[]> {
  const components = (await files.list()).map(componentName);
  assertDistinctNames(components);
  const sources = await Promise.all(
    components.map((component) => readSource(component, files)),
  );
  return sources
    .filter((source): source is ComponentSource => source !== undefined)
    .sort(compareNames);
}

/** What the registry publishes: a component's declaration without its body. */
function published(source: ComponentSource): ComponentContribution {
  const { kind, name, file, description, attributes } = source;
  return {
    kind,
    name,
    file,
    ...(description === undefined ? {} : { description }),
    attributes,
  };
}

/** A component file's tag name, after the name rules pass. */
interface ComponentName {
  readonly name: string;
  /** The file's path under `components/`, as `list()` reports it. */
  readonly path: string;
}

function componentName(path: string): ComponentName {
  const file = displayPath(path);
  if (path.includes("/")) {
    throw projectFileError(
      file,
      `a component lives directly in components/ — move it to components/${path.split("/").at(-1)}`,
    );
  }
  const name = path.replace(/\.(md|mdx)$/, "");
  if (!COMPONENT_NAME.test(name)) {
    throw projectFileError(
      file,
      `tag name "${name}" — expected a capital letter followed by letters or digits, e.g. components/KpiCard.md`,
    );
  }
  if ((PAGE_COMPONENT_TAGS as readonly string[]).includes(name)) {
    throw projectFileError(
      file,
      `tag "${name}" is a built-in page tag — expected a name outside the built-in list`,
    );
  }
  return { name, path };
}

/** Two files cannot provide one tag: which one declared the schema would be a coin toss. */
function assertDistinctNames(components: readonly ComponentName[]): void {
  const byName = new Map<string, ComponentName>();
  for (const component of components) {
    const existing = byName.get(component.name);
    if (existing !== undefined) {
      throw projectFileError(
        displayPath(component.path),
        `tag "${component.name}" is already provided by ${displayPath(existing.path)}`,
      );
    }
    byName.set(component.name, component);
  }
}

/** The source one listed file gives, or undefined when it was deleted mid-read. */
async function readSource(
  component: ComponentName,
  files: ComponentFiles,
): Promise<ComponentSource | undefined> {
  const body = await files.read(component.path);
  // A component deleted between the list and the read (common mid-edit) is
  // skipped — the file watcher re-discovers on the next load.
  if (body === undefined) return undefined;
  return sourceFrom(component, body);
}

function sourceFrom(component: ComponentName, text: string): ComponentSource {
  const file = displayPath(component.path);
  const { frontmatter, body } = splitFrontmatter(text, file);
  assertFrontmatterKeys(frontmatter, file);
  const description = descriptionOf(frontmatter, file);
  return {
    kind: "page-tag",
    name: component.name,
    file,
    ...(description === undefined ? {} : { description }),
    attributes: componentAttributes(frontmatter.attributes, file),
    body,
  };
}

function assertFrontmatterKeys(
  frontmatter: Record<string, unknown>,
  file: string,
): void {
  for (const key of Object.keys(frontmatter)) {
    if ((FRONTMATTER_KEYS as readonly string[]).includes(key)) continue;
    throw projectFileError(file, unknownKeyDetail(key));
  }
}

/**
 * A key a page would also carry is the common mistake: `type:` marks a
 * component only where a file's kind is ambiguous, and a component's
 * directory already says it.
 */
function unknownKeyDetail(key: string): string {
  if (key === "type") {
    return `unknown front-matter key "type" — a component is a file in components/, so it declares no type`;
  }
  return `unknown front-matter key "${key}" — allowed keys: ${FRONTMATTER_KEYS.join(", ")}${didYouMean(key, FRONTMATTER_KEYS)}`;
}

function descriptionOf(
  frontmatter: Record<string, unknown>,
  file: string,
): string | undefined {
  const description = frontmatter.description;
  if (description === undefined) return undefined;
  if (typeof description === "string") return description;
  throw projectFileError(
    file,
    `description: ${JSON.stringify(description)} — expected a string`,
  );
}

function displayPath(path: string): string {
  return `components/${path}`;
}

function compareNames(
  a: ComponentContribution,
  b: ComponentContribution,
): number {
  if (a.name === b.name) return 0;
  return a.name < b.name ? -1 : 1;
}
