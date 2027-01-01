import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import type { AgentBrandTheme } from "@contract/agent";
import { AGENT_THEME_APPLY_METHOD } from "@contract/agent";
import { AgentThemeStyle } from "./agent-theme-style";
import { themeHandlers } from "./theme-handlers";
import {
  applyAgentTheme,
  clearAgentTheme,
  readAgentThemeRuntime,
} from "./theme-override";

const BRAND: AgentBrandTheme = {
  colors: { primary: { light: "#154886", dark: "#60a5fa" } },
  palette: {},
  scale: {},
  fonts: {},
};

class FakeComputedStyle {
  constructor(private readonly values: Record<string, string>) {}

  getPropertyValue(name: string): string {
    return this.values[name] ?? "";
  }
}

beforeEach(() => {
  clearAgentTheme();
  window.localStorage.clear();
  document.documentElement.classList.remove("dark");
  document.documentElement.style.colorScheme = "";
});

afterEach(() => {
  vi.unstubAllGlobals();
  clearAgentTheme();
});

describe("transient theme override", () => {
  it("mounts one override style with the server CSS and no stored state", () => {
    const { rerender } = render(<AgentThemeStyle />);
    expect(document.querySelector("style[data-biac-agent-theme]")).toBeNull();

    act(() => {
      applyAgentTheme({ brand: BRAND, css: ".light { --primary: #154886; }" });
    });
    rerender(<AgentThemeStyle />);

    const styles = document.querySelectorAll("style[data-biac-agent-theme]");
    expect(styles).toHaveLength(1);
    expect(styles[0]?.textContent).toContain("--primary: #154886");
    expect(window.localStorage).toHaveLength(0);

    act(() => {
      applyAgentTheme({ brand: BRAND, css: ".dark { --primary: #60a5fa; }" });
    });
    rerender(<AgentThemeStyle />);

    expect(
      document.querySelectorAll("style[data-biac-agent-theme]"),
    ).toHaveLength(1);
    expect(
      document.querySelector("style[data-biac-agent-theme]")?.textContent,
    ).toContain("--primary: #60a5fa");
  });

  it("applies mode without writing localStorage and restores mode state on clear", () => {
    applyAgentTheme({ mode: "dark" });

    expect(document.documentElement).toHaveClass("dark");
    expect(document.documentElement.style.colorScheme).toBe("dark");
    expect(window.localStorage.getItem("biac.theme")).toBeNull();

    applyAgentTheme({ mode: "light" });
    expect(document.documentElement).not.toHaveClass("dark");

    clearAgentTheme();
    expect(readAgentThemeRuntime([]).previewActive).toBe(false);
  });

  it("keeps the previous brand when a mode-only update arrives", () => {
    applyAgentTheme({ brand: BRAND, css: ".light { --primary: #154886; }" });

    applyAgentTheme({ mode: "dark" });

    const runtime = readAgentThemeRuntime([]);
    expect(runtime.previewBrand).toEqual(BRAND);
    expect(runtime.previewActive).toBe(true);
    expect(runtime.mode).toBe("dark");
  });

  it("reads computed token values for the requested names", () => {
    applyAgentTheme({ mode: "dark" });
    const style = new FakeComputedStyle({
      "--primary": " #60a5fa ",
      "font-size": "16px",
    });
    vi.stubGlobal("getComputedStyle", () => style);

    const runtime = readAgentThemeRuntime([
      "--primary",
      "--chart-scale",
      "font-size",
    ]);

    expect(runtime.tokens).toEqual({
      "--primary": "#60a5fa",
      "--chart-scale": "",
      "font-size": "16px",
    });
  });
});

describe("AgentThemeStyle", () => {
  it("is absent until a preview supplies CSS", () => {
    render(
      <>
        <AgentThemeStyle />
        <span>page</span>
      </>,
    );

    expect(screen.getByText("page")).toBeInTheDocument();
    expect(document.querySelector("style[data-biac-agent-theme]")).toBeNull();
  });

  it("mounts before the page's own brand style and after the project style", () => {
    document.body.innerHTML =
      '<style data-project-brand>.light{--primary:#000000;}</style><div id="test-root"></div>';
    const root = document.getElementById("test-root")!;
    render(
      <>
        <AgentThemeStyle />
        <style data-page-brand>{".light{--primary:#111111;}"}</style>
      </>,
      { container: root },
    );

    act(() => {
      applyAgentTheme({ brand: BRAND, css: ".light{--primary:#154886;}" });
    });

    const project = document.querySelector("style[data-project-brand]")!;
    const agent = document.querySelector("style[data-biac-agent-theme]")!;
    const page = document.querySelector("style[data-page-brand]")!;
    expect(
      project.compareDocumentPosition(agent) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      agent.compareDocumentPosition(page) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });
});

describe("theme bridge application", () => {
  it("has mounted the new style before the handler returns", () => {
    vi.stubGlobal(
      "getComputedStyle",
      () => new FakeComputedStyle({ "--primary": "#154886" }),
    );
    render(<AgentThemeStyle />);
    const handlers = themeHandlers();

    // Unit test dispatches through a constant method name defined in the contract.
    // nosemgrep: javascript.lang.security.audit.unsafe-dynamic-method
    const result = handlers[AGENT_THEME_APPLY_METHOD]?.({
      brand: BRAND,
      css: ".light { --primary: #154886; }",
      tokenNames: ["--primary"],
    });

    expect(result).toMatchObject({ tokens: { "--primary": "#154886" } });
    expect(
      document.querySelector("style[data-biac-agent-theme]")?.textContent,
    ).toContain("--primary: #154886");
  });
});
