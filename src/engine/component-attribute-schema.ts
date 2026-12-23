import { didYouMean } from "./closest-key.js";
import { isRecord } from "./config-shape.js";
import { projectFileError } from "./project-file-error.js";

/**
 * The attribute types a component may declare: exactly the ones the compile
 * enforces at every call site. A type that cannot be checked is a promise the
 * compile does not keep, so catalog-backed types wait for a column catalog.
 */
export const COMPONENT_ATTRIBUTE_TYPES = [
  "string",
  "number",
  "boolean",
  "query",
] as const;

export type ComponentAttributeType = (typeof COMPONENT_ATTRIBUTE_TYPES)[number];

/** A literal a call site may pass for an attribute — the compile checks it against the declared type. */
export type ComponentAttributeValue = string | number | boolean;

/** One declared attribute of a component, as its call sites are checked against it. */
export interface ComponentAttributeDeclaration {
  readonly type: ComponentAttributeType;
  readonly required: boolean;
  /** Used when a call site omits the attribute. */
  readonly default?: ComponentAttributeValue;
  readonly description?: string;
  /** The only values a call site may pass; a `string` attribute only. */
  readonly options?: readonly string[];
}

/** A component's declared attributes, keyed by the name a call site writes. */
export type ComponentAttributes = Readonly<
  Record<string, ComponentAttributeDeclaration>
>;

/**
 * One declaration, read by the name an author wrote. Own keys only: every
 * object inherits `constructor` and `toString`, so a plain read would find a
 * function where the component declared nothing — and report a missing value
 * for an attribute that does not exist.
 *
 * @example
 * declaredAttribute({ title: { type: "string", required: true } }, "title");
 * // → { type: "string", required: true }
 */
export function declaredAttribute(
  attributes: ComponentAttributes,
  name: string,
): ComponentAttributeDeclaration | undefined {
  return Object.hasOwn(attributes, name) ? attributes[name] : undefined;
}

/** Every key a declaration may carry, in the order an error names them. */
const DECLARATION_KEYS = [
  "type",
  "required",
  "default",
  "description",
  "options",
] as const;

// An attribute name is written three times over: as a JSX attribute at the
// call site, and as `{{$name}}` in the component's body text and SQL — so it
// stays one lowercase identifier.
const ATTRIBUTE_NAME = /^[a-z][A-Za-z0-9]*$/;

/**
 * The attributes a component file's `attributes:` front-matter declares, each
 * parsed once here so a call site is checked against a trusted shape. One bad
 * declaration fails the project at its file, naming the attribute and what it
 * expected.
 *
 * @example
 * componentAttributes({ value: { type: "number" } }, "components/KpiCard.md");
 * // → { value: { type: "number", required: false } }
 */
export function componentAttributes(
  raw: unknown,
  file: string,
): ComponentAttributes {
  if (raw === undefined || raw === null) return {};
  if (!isRecord(raw)) {
    throw projectFileError(
      file,
      `attributes: expected a mapping of attribute names to declarations, got ${shapeOf(raw)}`,
    );
  }
  // A name an author writes is looked up as an own key everywhere it travels
  // (`declaredAttribute`), so the record holds nothing it did not declare:
  // `__proto__` would otherwise reassign the prototype instead of a key.
  const attributes: Record<string, ComponentAttributeDeclaration> =
    Object.create(null);

  for (const [name, declaration] of Object.entries(raw)) {
    if (!ATTRIBUTE_NAME.test(name)) throw nameError(file, name);
    attributes[name] = attributeDeclaration(name, declaration, file);
  }
  return attributes;
}

/** One declaration, its keys checked before its values are read. */
function attributeDeclaration(
  name: string,
  raw: unknown,
  file: string,
): ComponentAttributeDeclaration {
  assertDeclarationShape(file, name, raw);
  assertDeclarationKeys(file, name, raw);
  const type = declarationType(file, name, raw.type);
  const options =
    raw.options === undefined
      ? undefined
      : optionsField(file, name, raw.options, type);
  const fallback =
    raw.default === undefined
      ? undefined
      : defaultValue(file, name, raw.default, type, options);
  return {
    type,
    required: requiredFlag(file, name, raw.required),
    ...(fallback === undefined ? {} : { default: fallback }),
    ...(raw.description === undefined
      ? {}
      : { description: descriptionField(file, name, raw.description) }),
    ...(options === undefined ? {} : { options }),
  };
}

/**
 * A declaration is a mapping with a `type:` field and no shorthand — evidence
 * taught us the shorthand's two misreadings are the common author mistake
 * (`data: query` for a type, `value: total` for a default), so each gets its
 * own fix.
 */
function assertDeclarationShape(
  file: string,
  name: string,
  raw: unknown,
): asserts raw is Record<string, unknown> {
  if (isRecord(raw)) return;
  if (typeof raw !== "string") {
    throw attributeError(
      file,
      name,
      `declares ${shapeOf(raw)} — expected a mapping with a type: field`,
    );
  }
  if (isAttributeType(raw)) {
    throw attributeError(
      file,
      name,
      `declares a shorthand "${raw}" — declare it as:\n  ${name}:\n    type: ${raw}`,
    );
  }
  throw attributeError(
    file,
    name,
    `is declared as "${raw}" — declare a type and a default:\n  ${name}:\n    type: string\n    default: ${raw}`,
  );
}

function assertDeclarationKeys(
  file: string,
  name: string,
  raw: Record<string, unknown>,
): void {
  for (const key of Object.keys(raw)) {
    if ((DECLARATION_KEYS as readonly string[]).includes(key)) continue;
    throw attributeError(
      file,
      name,
      `declares unknown key "${key}" — expected ${DECLARATION_KEYS.join(", ")}${didYouMean(key, DECLARATION_KEYS)}`,
    );
  }
}

function declarationType(
  file: string,
  name: string,
  raw: unknown,
): ComponentAttributeType {
  if (isAttributeType(raw)) return raw;
  const expected = `expected one of ${COMPONENT_ATTRIBUTE_TYPES.join(", ")}`;
  throw attributeError(
    file,
    name,
    raw === undefined
      ? `declares no type — ${expected}`
      : `declares type ${JSON.stringify(raw)} — ${expected}`,
  );
}

function isAttributeType(value: unknown): value is ComponentAttributeType {
  return (COMPONENT_ATTRIBUTE_TYPES as readonly unknown[]).includes(value);
}

function requiredFlag(file: string, name: string, raw: unknown): boolean {
  if (raw === undefined) return false;
  if (typeof raw === "boolean") return raw;
  throw attributeError(
    file,
    name,
    `declares required: ${JSON.stringify(raw)} — expected true or false`,
  );
}

function descriptionField(file: string, name: string, raw: unknown): string {
  if (typeof raw === "string") return raw;
  throw attributeError(
    file,
    name,
    `declares description: ${JSON.stringify(raw)} — expected a string`,
  );
}

function optionsField(
  file: string,
  name: string,
  raw: unknown,
  type: ComponentAttributeType,
): readonly string[] {
  if (type !== "string") {
    throw attributeError(
      file,
      name,
      `declares options on a ${type} attribute — options restrict a string attribute`,
    );
  }
  if (Array.isArray(raw) && raw.every((value) => typeof value === "string")) {
    return raw;
  }
  throw attributeError(
    file,
    name,
    `declares options: ${JSON.stringify(raw)} — expected a list of strings`,
  );
}

function defaultValue(
  file: string,
  name: string,
  raw: unknown,
  type: ComponentAttributeType,
  options: readonly string[] | undefined,
): ComponentAttributeValue {
  const expected = expectedDefault(type);
  if (!matchesType(raw, type)) {
    throw attributeError(
      file,
      name,
      `declares default: ${JSON.stringify(raw)} — expected ${expected}`,
    );
  }
  if (options !== undefined && !options.includes(String(raw))) {
    throw attributeError(
      file,
      name,
      `declares default: ${JSON.stringify(raw)} — expected one of the options ${options.join(", ")}`,
    );
  }
  return raw as ComponentAttributeValue;
}

function expectedDefault(type: ComponentAttributeType): string {
  if (type === "string") return "a string";
  if (type === "number") return "a number";
  if (type === "boolean") return "true or false";
  return "a query reference (a /queries/ path or a fence name)";
}

function matchesType(raw: unknown, type: ComponentAttributeType): boolean {
  if (type === "number") return typeof raw === "number" && Number.isFinite(raw);
  if (type === "boolean") return typeof raw === "boolean";
  return typeof raw === "string";
}

/** Names the offending attribute and what it should have been, at its file. */
function attributeError(file: string, name: string, detail: string): Error {
  return projectFileError(file, `attribute "${name}" ${detail}`);
}

function nameError(file: string, name: string): Error {
  return projectFileError(
    file,
    `attribute name "${name}" — expected a lowercase letter followed by letters or digits`,
  );
}

function shapeOf(value: unknown): string {
  if (Array.isArray(value)) return "an array";
  if (value === null) return "null";
  return typeof value;
}
