import { describe, expect, it } from "vitest";
import { waitForPrintReady, type PrintDocument } from "./print-ready";

/** A chart host the fake document reports: whether it shows, whether it painted. */
interface FakeHost {
  shown: boolean;
  ready: boolean;
  checkVisibility(): boolean;
}

function host(shown: boolean, ready: boolean): FakeHost {
  return { shown, ready, checkVisibility: () => shown };
}

/**
 * A document that answers the module's two selectors from `hosts` — the
 * whole contract `waitForPrintReady` reads — and settles fonts on demand.
 */
class FakePrintDocument implements PrintDocument {
  fonts?: { readonly ready: Promise<unknown> };
  readonly defaultView = null;
  readonly hosts: FakeHost[];
  readonly #readyAfter: number;
  #polls = 0;

  constructor(hosts: FakeHost[] = [], readyAfter = 0) {
    this.hosts = hosts;
    this.#readyAfter = readyAfter;
  }

  querySelectorAll(selector: string): ArrayLike<Element> {
    if (selector === "[data-echarts-ready]") {
      this.#polls += 1;
      if (this.#readyAfter > 0 && this.#polls >= this.#readyAfter) {
        this.hosts.forEach((entry) => {
          entry.ready = true;
        });
      }
      return this.hosts.filter((entry) => entry.ready) as unknown as Element[];
    }
    return this.hosts as unknown as Element[];
  }
}

describe("waitForPrintReady", () => {
  it("resolves at once on a page with no chart hosts", async () => {
    const doc = new FakePrintDocument();

    await expect(waitForPrintReady(doc, 200)).resolves.toBe(true);
  });

  it("waits for fonts before it looks at the charts", async () => {
    let settled = false;
    const doc = new FakePrintDocument([host(true, false)]);
    doc.fonts = {
      ready: new Promise((resolve) => {
        settled = true;
        resolve(undefined);
      }),
    };

    await waitForPrintReady(doc, 200);

    expect(settled).toBe(true);
  });

  it("resolves true once every shown host carries its ready mark", async () => {
    const doc = new FakePrintDocument([host(true, true), host(true, false)], 2);

    await expect(waitForPrintReady(doc, 500)).resolves.toBe(true);
  });

  it("does not wait on a host the page keeps hidden", async () => {
    const hiddenPanel = host(false, false);
    const doc = new FakePrintDocument([host(true, true), hiddenPanel]);

    await expect(waitForPrintReady(doc, 500)).resolves.toBe(true);
    expect(hiddenPanel.ready).toBe(false);
  });

  it("gives up at the deadline and says a shown chart never settled", async () => {
    const doc = new FakePrintDocument([host(true, true), host(true, false)]);

    await expect(waitForPrintReady(doc, 40)).resolves.toBe(false);
  });
});
