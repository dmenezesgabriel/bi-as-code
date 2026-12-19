import { describe, expect, it } from "vitest";
import type {
  AgentApplyThemeParams,
  AgentThemeRuntime,
  AgentThemeRuntimeParams,
} from "../contract/agent.js";
import {
  AGENT_THEME_APPLY_METHOD,
  AGENT_THEME_RUNTIME_METHOD,
} from "../contract/agent.js";
import type { AgentBridge } from "./agent-bridge.js";
import { createThemeToolHandlers } from "./agent-theme.js";
import type { ProjectConfig } from "./types.js";

const CONFIG: Pick<ProjectConfig, "theme" | "brand"> = {
  theme: "light",
  brand: { colors: {}, palette: {}, scale: {}, fonts: {} },
};

class FakeBridge implements AgentBridge {
  readonly calls: Array<{ method: string; params: unknown }> = [];
  runtime: AgentThemeRuntime = {
    mode: "light",
    previewActive: false,
    tokens: { "--primary": "#1c1917" },
  };
  nextRuntime: AgentThemeRuntime | undefined;

  async request<Result>(method: string, params: unknown): Promise<Result> {
    this.calls.push({ method, params });
    const result = this.nextRuntime ?? this.runtime;
    if (method === AGENT_THEME_APPLY_METHOD) this.runtime = result;
    return result as Result;
  }

  applyCalls(): AgentApplyThemeParams[] {
    return this.calls
      .filter((call) => call.method === AGENT_THEME_APPLY_METHOD)
      .map((call) => call.params as AgentApplyThemeParams);
  }

  runtimeCalls(): AgentThemeRuntimeParams[] {
    return this.calls
      .filter((call) => call.method === AGENT_THEME_RUNTIME_METHOD)
      .map((call) => call.params as AgentThemeRuntimeParams);
  }
}

function fixture() {
  const bridge = new FakeBridge();
  const handlers = createThemeToolHandlers(async () => CONFIG, bridge);
  return { bridge, handlers };
}

describe("get_theme", () => {
  it("reports the config mode, resolved mode, brands and computed tokens", async () => {
    const { bridge, handlers } = fixture();
    bridge.runtime = {
      mode: "dark",
      previewActive: false,
      tokens: { "--primary": "#e7e5e4" },
    };

    const result = await handlers.getTheme();

    expect(result).toEqual({
      configMode: "light",
      resolvedMode: "dark",
      configBrand: CONFIG.brand,
      effectiveBrand: CONFIG.brand,
      previewActive: false,
      tokens: { "--primary": "#e7e5e4" },
    });
    expect(bridge.runtimeCalls()[0]?.tokenNames).toContain("--primary");
    expect(bridge.runtimeCalls()[0]?.tokenNames).toContain("--chart-scale");
    expect(bridge.runtimeCalls()[0]?.tokenNames).toContain("font-size");
  });

  it("reports the preview brand as effective while a preview is active", async () => {
    const { bridge, handlers } = fixture();
    const previewBrand = {
      ...CONFIG.brand,
      colors: { primary: { light: "#154886", dark: "#60a5fa" } },
    };
    bridge.runtime = {
      mode: "dark",
      previewActive: true,
      previewBrand,
      tokens: {},
    };

    const result = await handlers.getTheme();

    expect(result.previewActive).toBe(true);
    expect(result.effectiveBrand).toEqual(previewBrand);
    expect(result.configBrand).toEqual(CONFIG.brand);
  });
});

describe("set_theme", () => {
  it("applies a mode change without clearing or setting storage", async () => {
    const { bridge, handlers } = fixture();
    bridge.nextRuntime = {
      mode: "dark",
      previewActive: true,
      tokens: { "--primary": "#e7e5e4" },
    };

    const result = await handlers.setTheme({ mode: "dark" });

    expect(result.resolvedMode).toBe("dark");
    expect(result.previewActive).toBe(true);
    expect(bridge.applyCalls()).toEqual([
      {
        mode: "dark",
        tokenNames: expect.any(Array),
      },
    ]);
  });

  it("validates and emits CSS for a brand patch", async () => {
    const { bridge, handlers } = fixture();
    const brand = {
      ...CONFIG.brand,
      colors: { primary: { light: "#154886", dark: "#60a5fa" } },
    };
    bridge.nextRuntime = {
      mode: "light",
      previewActive: true,
      previewBrand: brand,
      tokens: { "--primary": "#154886" },
    };

    const result = await handlers.setTheme({
      brand: { colors: { primary: { light: "#154886", dark: "#60a5fa" } } },
    });

    expect(result.effectiveBrand).toEqual(brand);
    const applied = bridge.applyCalls()[0];
    expect(applied?.brand).toEqual(brand);
    expect(applied?.css).toContain("--primary: #154886;");
    expect(applied?.css).toContain("--primary: #60a5fa;");
  });

  it("merges a partial patch over the current preview brand", async () => {
    const { bridge, handlers } = fixture();
    const previewBrand = {
      ...CONFIG.brand,
      colors: { primary: { light: "#154886", dark: "#60a5fa" } },
      fonts: { body: "serif" as const },
    };
    bridge.runtime = {
      mode: "light",
      previewActive: true,
      previewBrand,
      tokens: {},
    };
    bridge.nextRuntime = {
      mode: "dark",
      previewActive: true,
      previewBrand: {
        ...previewBrand,
        colors: { primary: { light: "#2060a8", dark: "#60a5fa" } },
      },
      tokens: {},
    };

    await handlers.setTheme({
      mode: "dark",
      brand: { colors: { primary: { light: "#2060a8" } } },
    });

    const applied = bridge.applyCalls()[0];
    expect(applied?.brand?.colors.primary).toEqual({
      light: "#2060a8",
      dark: "#60a5fa",
    });
    expect(applied?.brand?.fonts).toEqual({ body: "serif" });
  });

  it("keeps a merged colour pair valid when the patch omits one mode", async () => {
    const { bridge, handlers } = fixture();
    bridge.runtime = {
      mode: "light",
      previewActive: true,
      previewBrand: {
        ...CONFIG.brand,
        colors: { primary: { light: "#154886", dark: "#60a5fa" } },
      },
      tokens: {},
    };

    await handlers.setTheme({
      brand: { colors: { primary: { light: "#2060a8" } } },
    });

    expect(bridge.applyCalls()[0]?.brand?.colors.primary).toEqual({
      light: "#2060a8",
      dark: "#60a5fa",
    });
  });

  it("refuses an inaccessible colour with the config error and applies nothing", async () => {
    const { bridge, handlers } = fixture();

    await expect(
      handlers.setTheme({
        brand: { colors: { primary: { light: "#fdf6e3", dark: "#60a5fa" } } },
      }),
    ).rejects.toThrow(
      /brand\.colors\.primary\.light: #fdf6e3 against --primary-foreground #ffffff measures .* expected at least 4\.5:1/,
    );
    expect(bridge.applyCalls()).toEqual([]);
  });

  it("refuses a colour pair missing a mode when no preview supplies it", async () => {
    const { bridge, handlers } = fixture();

    await expect(
      handlers.setTheme({
        brand: { colors: { primary: { light: "#154886" } } },
      }),
    ).rejects.toThrow(/brand\.colors\.primary/);
    expect(bridge.applyCalls()).toEqual([]);
  });

  it("refuses an unknown runtime mode before touching the page", async () => {
    const { bridge, handlers } = fixture();

    await expect(handlers.setTheme({ mode: "system" })).rejects.toThrow(
      /set_theme\.mode: expected "light" \| "dark", got "system"/,
    );
    expect(bridge.calls).toEqual([]);
  });

  it("refuses unknown top-level parameters", async () => {
    const { bridge, handlers } = fixture();

    await expect(handlers.setTheme({ theme: "dark" })).rejects.toThrow(
      /set_theme: unknown key/,
    );
    expect(bridge.calls).toEqual([]);
  });
});
