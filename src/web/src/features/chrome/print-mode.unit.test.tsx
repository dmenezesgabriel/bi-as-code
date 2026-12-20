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
});

afterEach(() => {
  vi.restoreAllMocks();
  delete document.documentElement.dataset.printPaper;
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
