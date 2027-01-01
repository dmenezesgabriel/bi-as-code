import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgentBrandTheme } from "@contract/agent";
import {
  AGENT_THEME_APPLY_METHOD,
  AGENT_THEME_RUNTIME_METHOD,
} from "@contract/agent";
import { themeHandlers } from "./theme-handlers";
import { clearAgentTheme, readAgentThemeRuntime } from "./theme-override";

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

describe("themeHandlers", () => {
  it("applies validated mode and brand together and returns the new runtime", () => {
    vi.stubGlobal(
      "getComputedStyle",
      () =>
        new FakeComputedStyle({
          "--primary": document.documentElement.classList.contains("dark")
            ? "#60a5fa"
            : "#154886",
        }),
    );
    const handlers = themeHandlers();

    // Unit test dispatches through a constant method name defined in the contract.
    // nosemgrep: javascript.lang.security.audit.unsafe-dynamic-method
    const result = handlers[AGENT_THEME_APPLY_METHOD]?.({
      mode: "dark",
      brand: BRAND,
      css: ".dark { --primary: #60a5fa; }",
      tokenNames: ["--primary"],
    });

    expect(result).toEqual({
      mode: "dark",
      previewActive: true,
      previewBrand: BRAND,
      tokens: { "--primary": "#60a5fa" },
    });
    expect(document.documentElement).toHaveClass("dark");
    expect(readAgentThemeRuntime([]).previewBrand).toEqual(BRAND);
    expect(window.localStorage.getItem("biac.theme")).toBeNull();
  });

  it("reads the current runtime and requested computed tokens", () => {
    const handlers = themeHandlers();
    // Unit test dispatches through a constant method name defined in the contract.
    // nosemgrep: javascript.lang.security.audit.unsafe-dynamic-method
    handlers[AGENT_THEME_APPLY_METHOD]?.({ mode: "dark", tokenNames: [] });
    vi.stubGlobal(
      "getComputedStyle",
      () => new FakeComputedStyle({ "--primary": "#e7e5e4" }),
    );

    // Unit test dispatches through a constant method name defined in the contract.
    // nosemgrep: javascript.lang.security.audit.unsafe-dynamic-method
    const result = handlers[AGENT_THEME_RUNTIME_METHOD]?.({
      tokenNames: ["--primary"],
    });

    expect(result).toEqual({
      mode: "dark",
      previewActive: true,
      tokens: { "--primary": "#e7e5e4" },
    });
  });

  it("refuses a malformed bridge apply before changing mode", () => {
    const handlers = themeHandlers();

    expect(() =>
      // Unit test dispatches through a constant method name defined in the contract.
      // nosemgrep: javascript.lang.security.audit.unsafe-dynamic-method
      handlers[AGENT_THEME_APPLY_METHOD]?.({
        mode: "system",
        tokenNames: [],
      }),
    ).toThrow(/mode: expected "light" \| "dark"/);
    expect(document.documentElement).not.toHaveClass("dark");
  });

  it("refuses brand CSS without a brand and a brand without CSS", () => {
    const handlers = themeHandlers();

    expect(() =>
      // Unit test dispatches through a constant method name defined in the contract.
      // nosemgrep: javascript.lang.security.audit.unsafe-dynamic-method
      handlers[AGENT_THEME_APPLY_METHOD]?.({
        css: ".dark {}",
        tokenNames: [],
      }),
    ).toThrow(/brand and css/);
    expect(() =>
      // Unit test dispatches through a constant method name defined in the contract.
      // nosemgrep: javascript.lang.security.audit.unsafe-dynamic-method
      handlers[AGENT_THEME_APPLY_METHOD]?.({
        brand: BRAND,
        tokenNames: [],
      }),
    ).toThrow(/brand and css/);
  });
});
