import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import type { BiacConfig } from "virtual:biac-config";
import { applyAgentTheme, clearAgentTheme } from "../agent/theme-override";
import { stubMatchMedia } from "./match-media.stub";
import { useTheme } from "./use-theme";

/**
 * The hook has no DOM of its own — a probe renders the resolved mode and
 * exposes toggle() so assertions can read the applied `dark` class and the
 * persisted key alongside the returned value.
 */
function Probe({ configTheme }: { configTheme: BiacConfig["theme"] }) {
  const { mode, toggle, choose } = useTheme(configTheme);
  const [chosen, setChosen] = useState("");
  return (
    <>
      <button
        type="button"
        data-testid="mode"
        data-mode={mode}
        onClick={toggle}
      >
        {mode}
      </button>
      <button
        type="button"
        data-testid="choose-dark"
        onClick={() => setChosen(choose("dark"))}
      >
        choose dark
      </button>
      <output data-testid="chosen">{chosen}</output>
    </>
  );
}

beforeEach(() => {
  clearAgentTheme();
  window.localStorage.clear();
  document.documentElement.classList.remove("dark");
  document.documentElement.style.colorScheme = "";
});

afterEach(() => {
  clearAgentTheme();
  vi.unstubAllGlobals();
});

function mode(): string | undefined {
  return screen.getByTestId("mode").dataset.mode;
}

describe("useTheme", () => {
  it("resolves and applies the config default when nothing is stored", () => {
    render(<Probe configTheme="dark" />);

    expect(mode()).toBe("dark");
    expect(document.documentElement).toHaveClass("dark");
    expect(document.documentElement.style.colorScheme).toBe("dark");
  });

  it("prefers a stored choice over the config default", () => {
    window.localStorage.setItem("biac.theme", "light");

    render(<Probe configTheme="dark" />);

    expect(mode()).toBe("light");
    expect(document.documentElement).not.toHaveClass("dark");
  });

  it("follows live prefers-color-scheme flips while unresolved", () => {
    const media = stubMatchMedia(true);
    render(<Probe configTheme="system" />);

    expect(mode()).toBe("dark");

    act(() => media.setMatches(false));

    expect(mode()).toBe("light");
    expect(document.documentElement).not.toHaveClass("dark");
  });

  it("toggle flips the mode and persists the explicit choice", () => {
    render(<Probe configTheme="system" />);
    const probe = screen.getByTestId("mode");

    fireEvent.click(probe);

    expect(mode()).toBe("dark");
    expect(document.documentElement).toHaveClass("dark");
    expect(window.localStorage.getItem("biac.theme")).toBe("dark");

    fireEvent.click(probe);

    expect(mode()).toBe("light");
    expect(window.localStorage.getItem("biac.theme")).toBe("light");
  });

  it("lets a transient agent mode win over config and storage without persisting it", () => {
    window.localStorage.setItem("biac.theme", "light");
    render(<Probe configTheme="light" />);

    act(() => {
      applyAgentTheme({ mode: "dark" });
    });

    expect(mode()).toBe("dark");
    expect(document.documentElement).toHaveClass("dark");
    expect(window.localStorage.getItem("biac.theme")).toBe("light");
  });

  it("choose applies and persists an explicit mode, answering with it", () => {
    render(<Probe configTheme="light" />);

    fireEvent.click(screen.getByTestId("choose-dark"));

    expect(mode()).toBe("dark");
    expect(document.documentElement).toHaveClass("dark");
    expect(window.localStorage.getItem("biac.theme")).toBe("dark");
    expect(screen.getByTestId("chosen")).toHaveTextContent("dark");
  });

  it("choose answers with the agent preview's mode while it holds the page", () => {
    render(<Probe configTheme="light" />);
    act(() => {
      applyAgentTheme({ mode: "light" });
    });

    fireEvent.click(screen.getByTestId("choose-dark"));

    expect(mode()).toBe("light");
    expect(screen.getByTestId("chosen")).toHaveTextContent("light");
    expect(window.localStorage.getItem("biac.theme")).toBe("dark");
  });
});
