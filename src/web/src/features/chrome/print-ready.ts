/** How long the Print control waits for charts to paint before printing anyway. */
export const PRINT_READY_TIMEOUT_MS = 5_000;

/** The two marks `src/web/src/features/widgets/charts/echart.tsx` puts on a host. */
const CHART_HOST = "[data-echarts-theme]";
const CHART_READY = "[data-echarts-ready]";

/**
 * The part of a document this module needs — a real `Document` satisfies it,
 * and a test can stand a counted fake in its place.
 */
export interface PrintDocument {
  readonly fonts?: { readonly ready: Promise<unknown> };
  readonly defaultView?: {
    readonly requestAnimationFrame?: (callback: () => void) => number;
  } | null;
  querySelectorAll(selector: string): ArrayLike<Element>;
}

/**
 * Waits until every chart host on the page has painted, so a print started
 * from the page's own control carries finished charts rather than the empty
 * box a host shows before its first paint. Bounded: a chart that never
 * settles must not hold the reader's print forever, so a timed-out wait
 * resolves the page for printing anyway and reports that it did.
 *
 * @example
 * const ready = await waitForPrintReady(document);
 * window.print(); // ready is false when a chart never settled
 */
export async function waitForPrintReady(
  doc: PrintDocument,
  timeoutMs = PRINT_READY_TIMEOUT_MS,
): Promise<boolean> {
  await fontsSettled(doc);
  const deadline = performance.now() + timeoutMs;
  while (chartsPending(doc) && performance.now() < deadline) {
    await nextFrame(doc);
  }
  // The last host set its ready mark inside its own paint; one more frame
  // lets that paint reach the canvas the sheet copies.
  await nextFrame(doc);
  return !chartsPending(doc);
}

async function fontsSettled(doc: PrintDocument): Promise<void> {
  const ready = doc.fonts?.ready;
  if (ready !== undefined) await ready;
}

/** A host without its ready mark has not painted the applied option yet. */
function chartsPending(doc: PrintDocument): boolean {
  return (
    doc.querySelectorAll(CHART_HOST).length !==
    doc.querySelectorAll(CHART_READY).length
  );
}

function nextFrame(doc: PrintDocument): Promise<void> {
  const request = doc.defaultView?.requestAnimationFrame;
  if (request === undefined) {
    return new Promise((resolve) => setTimeout(resolve, 16));
  }
  return new Promise((resolve) => {
    request(() => resolve());
  });
}
