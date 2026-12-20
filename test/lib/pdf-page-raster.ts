import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * A rasterised PDF page: RGB triplets row-major, top-left origin. Poppler
 * gives pixels, which is what a print assertion needs — the PDF's own
 * geometry does not show whether a canvas was clipped before the sheet was
 * copied.
 */
export interface Sheet {
  readonly width: number;
  readonly height: number;
  /** The `#rrggbb` colour at `x`, `y`. */
  colourAt(x: number, y: number): string;
}

/** Runs work on a PDF written to a throwaway directory. */
function withPdf<T>(pdf: Buffer, run: (file: string, dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), "biac-sheet-"));
  try {
    const file = join(dir, "sheet.pdf");
    writeFileSync(file, pdf);
    return run(file, dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * The sheet's text, one string per page break, from poppler's `pdftotext`
 * in layout mode. Throws with the binary's own error when poppler is
 * missing, so a machine without it fails loudly rather than skipping.
 */
export function pdfText(pdf: Buffer): string {
  return withPdf(pdf, (file) =>
    // eslint-disable-next-line sonarjs/no-os-command-from-path -- poppler is the machine's own tool (CI installs it, pinned by major there); a fixed path would run a different binary than the one the gate measured
    execFileSync("pdftotext", ["-layout", file, "-"], {
      encoding: "utf8",
    }),
  );
}

/** How many sheets the PDF holds, read from `pdfinfo`. */
export function pdfPageCount(pdf: Buffer): number {
  const info = withPdf(pdf, (file) =>
    // eslint-disable-next-line sonarjs/no-os-command-from-path -- poppler is the machine's own tool (CI installs it, pinned by major there); a fixed path would run a different binary than the one the gate measured
    execFileSync("pdfinfo", [file], { encoding: "utf8" }),
  );
  const pages = info.match(/^Pages:\s+(\d+)$/m);
  if (pages === null) throw new Error(`no page count in pdfinfo: ${info}`);
  return Number(pages[1]);
}

/**
 * Rasterises one sheet at `dpi`. `pdftoppm` writes a P6 PPM next to the PDF;
 * poppler's default page size is Letter, so 100 dpi gives an 850x1100 sheet.
 *
 * @example
 * const sheet = rasterisePdfPage(await page.pdf(), 2);
 * sheet.colourAt(10, 10); // "#ffffff"
 */
export function rasterisePdfPage(pdf: Buffer, page: number, dpi = 100): Sheet {
  const ppm = withPdf(pdf, (file, dir) => {
    const prefix = join(dir, "sheet");
    execFileSync(
      // eslint-disable-next-line sonarjs/no-os-command-from-path -- poppler is the machine's own tool (CI installs it, pinned by major there); a fixed path would run a different binary than the one the gate measured
      "pdftoppm",
      [
        "-f",
        String(page),
        "-l",
        String(page),
        "-r",
        String(dpi),
        "-singlefile",
        file,
        prefix,
      ],
      { stdio: "pipe" },
    );
    return readFileSync(`${prefix}.ppm`);
  });
  return parsePpm(ppm);
}

/** A P6 (binary RGB, 8 bits per channel) PPM as a `Sheet`. */
export function parsePpm(bytes: Buffer): Sheet {
  const header = bytes.subarray(0, 64).toString("latin1");
  const match = header.match(/^P6\s+(\d+)\s+(\d+)\s+(\d+)\s/);
  if (match === null) throw new Error(`not a P6 PPM: ${header.slice(0, 24)}`);
  const width = Number(match[1]);
  const height = Number(match[2]);
  const max = Number(match[3]);
  if (max !== 255) throw new Error(`expected 8-bit PPM, got max ${max}`);
  const offset = match[0].length;
  const expected = width * height * 3;
  const pixels = bytes.subarray(offset);
  if (pixels.length < expected) {
    throw new Error(
      `truncated PPM: ${pixels.length} of ${expected} bytes for ${width}x${height}`,
    );
  }
  const hex = (value: number): string => value.toString(16).padStart(2, "0");
  return {
    width,
    height,
    colourAt(x, y) {
      if (x < 0 || y < 0 || x >= width || y >= height) {
        throw new Error(`(${x}, ${y}) is outside ${width}x${height}`);
      }
      const at = (y * width + x) * 3;
      return `#${hex(pixels[at]!)}${hex(pixels[at + 1]!)}${hex(pixels[at + 2]!)}`;
    },
  };
}
