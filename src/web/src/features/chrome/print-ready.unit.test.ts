import { describe, expect, it } from "vitest";
import { waitForPrintReady, type PrintDocument } from "./print-ready";

/**
 * A document that answers the module's two selectors with counts — the whole
 * contract `waitForPrintReady` reads — and settles fonts on demand.
 */
class FakePrintDocument implements PrintDocument {
  fonts?: { readonly ready: Promise<unknown> };
  readonly defaultView = null;
  #hosts = 0;
  #ready = 0;
  #polls = 0;
  readonly readyAfter: number;

  constructor({ hosts = 0, ready = 0, readyAfter = 0 } = {}) {
    this.#hosts = hosts;
    this.#ready = ready;
    this.readyAfter = readyAfter;
  }

  querySelectorAll(selector: string): ArrayLike<Element> {
    if (selector === "[data-echarts-ready]") {
      this.#polls += 1;
      if (this.readyAfter > 0 && this.#polls >= this.readyAfter) {
        this.#ready = this.#hosts;
      }
      return { length: this.#ready };
    }
    return { length: this.#hosts };
  }
}

describe("waitForPrintReady", () => {
  it("resolves at once on a page with no chart hosts", async () => {
    const doc = new FakePrintDocument();

    await expect(waitForPrintReady(doc, 200)).resolves.toBe(true);
  });

  it("waits for fonts before it looks at the charts", async () => {
    let settled = false;
    const doc = new FakePrintDocument({ hosts: 1, ready: 0 });
    doc.fonts = {
      ready: new Promise((resolve) => {
        settled = true;
        resolve(undefined);
      }),
    };

    await waitForPrintReady(doc, 200);

    expect(settled).toBe(true);
  });

  it("resolves true once every host carries its ready mark", async () => {
    const doc = new FakePrintDocument({ hosts: 2, ready: 1, readyAfter: 2 });

    await expect(waitForPrintReady(doc, 500)).resolves.toBe(true);
  });

  it("gives up at the deadline and says the charts never settled", async () => {
    const doc = new FakePrintDocument({ hosts: 2, ready: 1 });

    await expect(waitForPrintReady(doc, 40)).resolves.toBe(false);
  });
});
