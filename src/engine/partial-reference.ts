/** The directory a project's reusable page fragments live in. */
const PARTIALS_DIR = "partials";
const PARTIALS_PREFIX = `/${PARTIALS_DIR}/`;
const PARTIAL_EXTENSIONS = [".md", ".mdx"] as const;

/** A fragment a page names, as the path under `partials/`. */
export interface PartialReference {
  /** `sections/footer.md` — the name the reader reads and `list` reports. */
  readonly name: string;
}

/** A `file` attribute read as a reference, or why it names no fragment. */
export type PartialReferenceRead =
  | { readonly ok: true; readonly reference: PartialReference }
  | { readonly ok: false; readonly error: string };

/**
 * Reads a `<Partial file="…">` value as a reference to one fragment.
 *
 * One rule, no relative layer: the value starts at the project root with
 * `/partials/` and names the markdown file as it sits on disk, so a
 * reference never depends on the directory its page lives in. Every
 * rejection is a sentence naming the value that was written and the shape
 * expected, because it reaches the author as a compile error.
 *
 * @example
 * partialReference("/partials/sections/footer.md");
 * // → { ok: true, reference: { name: "sections/footer.md" } }
 * partialReference("footer.md");
 * // → { ok: false, error: 'file="footer.md" names no partial — expected…' }
 */
export function partialReference(written: string): PartialReferenceRead {
  const rejected = rejectReference(written);
  if (rejected) return { ok: false, error: rejected };
  return {
    ok: true,
    reference: { name: written.slice(PARTIALS_PREFIX.length) },
  };
}

/** `sections/footer.md` → `partials/sections/footer.md`, the project-root path. */
export function partialFilePath(name: string): string {
  return `${PARTIALS_DIR}/${name}`;
}

/**
 * Why `written` names no fragment, or `undefined` when it does. Order
 * matters: the prefix decides which directory is read, the segments decide
 * whether the read may leave it, and the extension decides whether it is a
 * markdown file at all.
 */
function rejectReference(written: string): string | undefined {
  if (!written.startsWith(PARTIALS_PREFIX)) return rejectShape(written);
  const name = written.slice(PARTIALS_PREFIX.length);
  if (!isMarkdownName(name)) return rejectExtension(written);
  if (!hasPlainSegments(name)) return rejectSegments(written);
  return undefined;
}

function isMarkdownName(name: string): boolean {
  if (name === "") return false;
  return PARTIAL_EXTENSIONS.some((extension) => name.endsWith(extension));
}

/** A `.` or `..` segment is how a reference climbs; the reader contains it too. */
function hasPlainSegments(name: string): boolean {
  return name
    .split("/")
    .every((segment) => segment !== "" && segment !== "." && segment !== "..");
}

function rejectShape(written: string): string {
  // Error text only, not HTML.
  // nosemgrep: javascript.lang.security.html-in-template-string
  return `file="${written}" names no partial — expected file="/partials/<name>.md" from the project root`;
}

function rejectExtension(written: string): string {
  return `file="${written}" is not a markdown fragment — expected a .md or .mdx file under /partials/`;
}

function rejectSegments(written: string): string {
  const segments = written.slice(PARTIALS_PREFIX.length).split("/");
  if (segments.includes("..")) return rejectClimb(written);
  if (segments.includes("."))
    // Error text only, not HTML.
    // nosemgrep: javascript.lang.security.html-in-template-string
    return `file="${written}" resolves through a . segment — expected file="/partials/<name>.md"`;
  // Error text only, not HTML.
  // nosemgrep: javascript.lang.security.html-in-template-string
  return `file="${written}" has an empty path segment — expected file="/partials/<name>.md"`;
}

function rejectClimb(written: string): string {
  return `file="${written}" climbs out of /partials/ — expected a path under /partials/`;
}
