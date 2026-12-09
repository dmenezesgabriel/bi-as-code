import geistMonoUrl from "../../assets/fonts/GeistMono-Variable.woff2?url&no-inline";
import geistUrl from "../../assets/fonts/Geist-Variable.woff2?url&no-inline";

/** A face the widget's shadow tree can match, and the file that backs it. */
interface HostedFace {
  readonly family: string;
  readonly url: string;
}

// The same two faces `src/web/src/fonts.css` declares for the page. The
// shadow root carries the stylesheet as text, and a library build base64-
// inlines every `url()` in that text, so its `font-family` names resolve
// against faces registered on the host document instead.
const HOSTED_FACES: readonly HostedFace[] = [
  { family: "Geist", url: geistUrl },
  { family: "Geist Mono", url: geistMonoUrl },
];

/**
 * Registers the self-hosted faces on the host page's font set, once per
 * document, so a mounted widget's shadow tree paints in Geist. The `?url`
 * import gives each file's build-time URL, resolved against this module so
 * it points at the publishing origin wherever the module is served from.
 * Environments without the font loading API (jsdom) are left alone.
 *
 * @example
 * registerWidgetFonts(); // before the widget's first paint
 */
export function registerWidgetFonts(doc: Document = document): void {
  if (!("fonts" in doc)) return;
  for (const face of HOSTED_FACES) {
    if (hasFace(doc.fonts, face.family)) continue;
    doc.fonts.add(
      new FontFace(face.family, faceSource(face.url), {
        weight: "100 900",
        display: "swap",
      }),
    );
  }
}

function hasFace(fonts: FontFaceSet, family: string): boolean {
  for (const face of fonts) if (face.family === family) return true;
  return false;
}

function faceSource(url: string): string {
  return `url("${new URL(url, import.meta.url).href}")`;
}
