/**
 * An author-facing project defect, located at its file so the error catalog
 * reports it where it is read and a compile can point at the line when one is
 * known. Discovery failures use this shape; a compile's own `file.fail` does
 * the same for a page.
 *
 * @example
 * throw projectFileError("components/Table.md", "tag \"Table\" is a built-in page tag");
 */
export function projectFileError(
  file: string,
  detail: string,
): Error & { id: string; loc: { file: string } } {
  const located = new Error(`${file}: ${detail}`);
  return Object.assign(located, { id: file, loc: { file } });
}
