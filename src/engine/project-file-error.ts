/**
 * An author-facing project defect, located at its file so the error catalog
 * reports it where it is read and a compile can point at the line when one is
 * known. Discovery failures use this shape; a compile's own `file.fail` does
 * the same for a page.
 *
 * `position` is for a defect read from a file that is not the page being
 * compiled — a component's body — whose line the author needs to find it.
 *
 * @example
 * throw projectFileError("components/Table.md", 'tag "Table" is a built-in page tag');
 * throw projectFileError("components/KpiCard.md", '{{$titel}} names no attribute', { line: 7 });
 */
export function projectFileError(
  file: string,
  detail: string,
  position?: { readonly line?: number; readonly column?: number },
): Error & {
  id: string;
  loc: { file: string; line?: number; column?: number };
} {
  const line = position?.line;
  const located = new Error(
    line === undefined ? `${file}: ${detail}` : `${file}:${line}: ${detail}`,
  );
  return Object.assign(located, {
    id: file,
    loc: { file, ...position },
  });
}
