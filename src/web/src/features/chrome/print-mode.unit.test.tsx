import fc from "fast-check";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  PRINT_LAYOUT_EVENT,
  PrintModeProvider,
  usePrintMode,
} from "./print-mode";

/** Shows the three state flags and offers the control's own entry. */
function Probe() {
  const { printing, preparing, paper, printPage } = usePrintMode();
  return (
    <>
      <output data-testid="printing">{String(printing)}</output>
      <output data-testid="preparing">{String(preparing)}</output>
      <output data-testid="paper">{String(paper)}</output>
      <button type="button" onClick={printPage}>
        print
      </button>
    </>
  );
}

const flag = (name: string): string | null =>
  screen.getByTestId(name).textContent;

function fireWindowEvent(name: string): void {
  act(() => {
    window.dispatchEvent(new Event(name));
  });
}

beforeEach(() => {
  vi.spyOn(window, "print").mockImplementation(() => {});
  delete document.documentElement.dataset.printPaper;
  document.documentElement.style.colorScheme = "";
});

afterEach(() => {
  vi.restoreAllMocks();
  delete document.documentElement.dataset.printPaper;
  document.documentElement.classList.remove("dark");
  document.documentElement.style.colorScheme = "";
});

describe("PrintModeProvider", () => {
  it("lays the page out for paper on the browser's own beforeprint", () => {
    render(
      <PrintModeProvider>
        <Probe />
      </PrintModeProvider>,
    );

    fireWindowEvent("beforeprint");

    expect(flag("printing")).toBe("true");
  });

  it("puts the light token set on the page for a browser-initiated print", () => {
    render(
      <PrintModeProvider>
        <Probe />
      </PrintModeProvider>,
    );

    fireWindowEvent("beforeprint");

    // A sheet is white whatever mode the reader chose: the light set is the
    // legible one on paper, and a browser may drop the dark background.
    expect(flag("paper")).toBe("true");
    expect(document.documentElement.dataset.printPaper).toBe("");
  });

  it("prints a light canvas whatever the reader's colour scheme", () => {
    document.documentElement.classList.add("dark");
    render(
      <PrintModeProvider>
        <Probe />
      </PrintModeProvider>,
    );

    fireWindowEvent("beforeprint");

    // The browser paints its own canvas with `color-scheme`, and a dark one
    // prints a black margin around the sheet even with backgrounds exact.
    expect(document.documentElement.style.colorScheme).toBe("light");

    fireWindowEvent("afterprint");

    expect(document.documentElement.style.colorScheme).toBe("dark");
  });

  it("leaves a light reader in the light scheme after printing", () => {
    render(
      <PrintModeProvider>
        <Probe />
      </PrintModeProvider>,
    );

    fireWindowEvent("beforeprint");
    fireWindowEvent("afterprint");

    expect(document.documentElement.style.colorScheme).toBe("light");
  });

  it("announces the committed print layout, after the panels are revealed", () => {
    const seen: Array<{ printing: string | null; paper: string | null }> = [];
    const listener = () => {
      seen.push({
        printing: document.documentElement.dataset.printing ?? null,
        paper: document.documentElement.dataset.printPaper ?? null,
      });
    };
    window.addEventListener(PRINT_LAYOUT_EVENT, listener);
    render(
      <PrintModeProvider>
        <Probe />
      </PrintModeProvider>,
    );

    fireWindowEvent("beforeprint");

    // A chart that re-lays out on this event must measure the print layout.
    expect(seen).toEqual([{ printing: "", paper: "" }]);
    window.removeEventListener(PRINT_LAYOUT_EVENT, listener);
  });

  it("keeps the root attributes in step with its flags for any event order", () => {
    fc.assert(
      fc.property(fc.array(fc.boolean(), { maxLength: 8 }), (events) => {
        const { unmount } = render(
          <PrintModeProvider>
            <Probe />
          </PrintModeProvider>,
        );
        for (const isPrint of events) {
          fireWindowEvent(isPrint ? "beforeprint" : "afterprint");
          const root = document.documentElement;
          expect(root.hasAttribute("data-printing")).toBe(
            flag("printing") === "true",
          );
          expect(root.hasAttribute("data-print-paper")).toBe(
            flag("paper") === "true",
          );
        }
        unmount();
      }),
      { numRuns: 15 },
    );
  });

  it("releases the page when printing ends", () => {
    render(
      <PrintModeProvider>
        <Probe />
      </PrintModeProvider>,
    );
    fireWindowEvent("beforeprint");

    fireWindowEvent("afterprint");

    expect(flag("printing")).toBe("false");
  });

  it("prepares the paper copy, prints once, then releases the page", async () => {
    render(
      <PrintModeProvider>
        <Probe />
      </PrintModeProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "print" }));

    // The paper theme is a DOM attribute as well as a React value: the
    // stylesheet's light set answers to it.
    await waitFor(() =>
      expect(document.documentElement.dataset.printPaper).toBeDefined(),
    );
    expect(flag("printing")).toBe("true");
    expect(flag("paper")).toBe("true");
    await waitFor(() => expect(window.print).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(flag("printing")).toBe("false"));
    expect(document.documentElement.dataset.printPaper).toBeUndefined();
  });

  it("announces the print layout before it opens the dialog", async () => {
    // A chart sizes itself from its host, and the host is only the paper's
    // width once the print layout is on screen. The control must announce
    // that layout before it waits for charts — and certainly before print.
    const order: string[] = [];
    const listener = () => {
      order.push(
        document.documentElement.hasAttribute("data-printing")
          ? "layout:printing"
          : "layout:screen",
      );
    };
    window.addEventListener(PRINT_LAYOUT_EVENT, listener);
    vi.mocked(window.print).mockImplementation(() => {
      order.push(
        document.documentElement.hasAttribute("data-printing")
          ? "print:printing"
          : "print:screen",
      );
    });
    render(
      <PrintModeProvider waitForReady={() => Promise.resolve()}>
        <Probe />
      </PrintModeProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "print" }));

    await waitFor(() => expect(window.print).toHaveBeenCalled());
    expect(order.slice(0, 2)).toEqual(["layout:printing", "print:printing"]);
    window.removeEventListener(PRINT_LAYOUT_EVENT, listener);
  });

  it("ignores a second request while the first is still preparing", async () => {
    render(
      <PrintModeProvider>
        <Probe />
      </PrintModeProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "print" }));
    fireEvent.click(screen.getByRole("button", { name: "print" }));

    await waitFor(() => expect(window.print).toHaveBeenCalledTimes(1));
    expect(window.print).toHaveBeenCalledTimes(1);
  });
});
