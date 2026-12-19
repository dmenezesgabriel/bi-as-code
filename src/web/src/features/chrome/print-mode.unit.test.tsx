import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PrintModeProvider, usePrintMode } from "./print-mode";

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

  it("keeps the reader's theme for a browser-initiated print", () => {
    render(
      <PrintModeProvider>
        <Probe />
      </PrintModeProvider>,
    );

    fireWindowEvent("beforeprint");

    // A canvas cannot repaint in the beforeprint window, so a light theme
    // there would print an empty chart.
    expect(flag("paper")).toBe("false");
    expect(document.documentElement.dataset.printPaper).toBeUndefined();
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
