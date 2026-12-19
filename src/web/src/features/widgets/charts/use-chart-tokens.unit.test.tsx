import {
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import type { ThemeMode } from "../../chrome/theme";
import { PrintModeProvider, usePrintMode } from "../../chrome/print-mode";
import { ThemeModeProvider } from "../../chrome/theme-mode";
import { DARK_CHART_TOKENS, LIGHT_CHART_TOKENS } from "./chart-tokens.fixture";
import { tailwindFontStacks } from "../../../../tailwind-font-stacks";
import { useChartTokens } from "./use-chart-tokens";

// Tailwind's `--font-sans`, which `--body-font` resolves to by default. jsdom
// substitutes a custom property's `var()` into the computed value as a browser
// does (https://www.w3.org/TR/css-variables-1/#defining-variables); the stack a
// browser reads is asserted in test/e2e-browser/brand-theme.spec.ts.
const BODY_FONT = `"Geist", ${tailwindFontStacks().get("--font-sans")}`;

/** A `ThemeModeProvider` whose mode a test can flip between renders. */
class FakeThemeToggle {
  constructor(public mode: ThemeMode) {}

  Wrapper = ({ children }: { children: ReactNode }): ReactNode => (
    <ThemeModeProvider mode={this.mode}>{children}</ThemeModeProvider>
  );
}

function renderInMode(toggle: FakeThemeToggle) {
  return renderHook(() => useChartTokens(), { wrapper: toggle.Wrapper });
}

describe("useChartTokens", () => {
  it("reads the stylesheet's tokens for the resolved mode", () => {
    const { result } = renderInMode(new FakeThemeToggle("dark"));

    expect(result.current).toEqual({
      ...DARK_CHART_TOKENS,
      fontFamily: BODY_FONT,
    });
  });

  it("re-reads the tokens when the mode flips", () => {
    const toggle = new FakeThemeToggle("dark");
    const { result, rerender } = renderInMode(toggle);

    toggle.mode = "light";
    rerender();

    expect(result.current).toEqual({
      ...LIGHT_CHART_TOKENS,
      fontFamily: BODY_FONT,
    });
  });

  it("keeps one tokens object while the mode holds", () => {
    const { result, rerender } = renderInMode(new FakeThemeToggle("light"));
    const first = result.current;

    rerender();

    expect(result.current).toBe(first);
  });
});

/** Reads the tokens and offers the Print control's entry, as the shell wires it. */
function PaperProbe() {
  const { printPage } = usePrintMode();
  const tokens = useChartTokens();
  return (
    <>
      <output data-testid="background">{tokens.background}</output>
      <button type="button" onClick={printPage}>
        print
      </button>
    </>
  );
}

describe("useChartTokens on paper", () => {
  it("reads the light set for the paper copy whatever the reader's mode", async () => {
    let atPrint: string | null = null;
    vi.spyOn(window, "print").mockImplementation(() => {
      atPrint = screen.getByTestId("background").textContent;
    });
    render(
      <ThemeModeProvider mode="dark">
        <PrintModeProvider>
          <PaperProbe />
        </PrintModeProvider>
      </ThemeModeProvider>,
    );
    expect(screen.getByTestId("background")).toHaveTextContent(
      DARK_CHART_TOKENS.background,
    );

    fireEvent.click(screen.getByRole("button", { name: "print" }));

    await waitFor(() => expect(atPrint).toBe(LIGHT_CHART_TOKENS.background));
    await waitFor(() =>
      expect(screen.getByTestId("background")).toHaveTextContent(
        DARK_CHART_TOKENS.background,
      ),
    );
    vi.restoreAllMocks();
  });
});
