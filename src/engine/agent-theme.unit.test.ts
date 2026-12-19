import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  cleanupProjects,
  makeTempProject,
  writeProjectFile,
} from "../../test/lib/temp-project.js";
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

afterEach(() => {
  cleanupProjects();
});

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

function fixture(
  configFile = "/nonexistent/biac.config.ts",
  config: Pick<ProjectConfig, "theme" | "brand"> = CONFIG,
) {
  const bridge = new FakeBridge();
  const handlers = createThemeToolHandlers(
    async () => config,
    bridge,
    configFile,
  );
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

describe("write_theme_to_config", () => {
  const BRANDED_CONFIG: Pick<ProjectConfig, "theme" | "brand"> = {
    theme: "light",
    brand: {
      colors: { primary: { light: "#154886", dark: "#60a5fa" } },
      palette: {},
      scale: {},
      fonts: { body: "serif" },
    },
  };

  function writeFixture(source = 'export default { title: "Site" };\n') {
    const root = makeTempProject("biac-agent-theme-write-");
    const file = join(root, "biac.config.ts");
    writeProjectFile(root, "biac.config.ts", source);
    const { bridge, handlers } = fixture(file, BRANDED_CONFIG);
    return { bridge, handlers, file };
  }

  it("writes mode and a partial brand merged over the disk config without using the bridge", async () => {
    const { bridge, handlers, file } = writeFixture();

    const result = await handlers.writeThemeToConfig({
      mode: "dark",
      brand: { colors: { primary: { light: "#2060a8" } } },
    });

    expect(result).toEqual({
      configMode: "dark",
      configBrand: {
        ...BRANDED_CONFIG.brand,
        colors: { primary: { light: "#2060a8", dark: "#60a5fa" } },
      },
      reloaded: true,
    });
    expect(bridge.calls).toEqual([]);
    const text = readFileSync(file, "utf8");
    expect(text).toContain('title: "Site"');
    expect(text).toContain('theme: "dark"');
    expect(text).toContain('"light":"#2060a8"');
    expect(text).toContain('"dark":"#60a5fa"');
    expect(text).toContain('"body":"serif"');
  });

  it("refuses an inaccessible colour with the config error and leaves the file untouched", async () => {
    const source = 'export default { title: "Site", theme: "light" };\n';
    const { handlers, file } = writeFixture(source);

    await expect(
      handlers.writeThemeToConfig({
        brand: { colors: { primary: { light: "#fdf6e3", dark: "#60a5fa" } } },
      }),
    ).rejects.toThrow(
      /brand\.colors\.primary\.light: #fdf6e3 against --primary-foreground #ffffff measures .* expected at least 4\.5:1/,
    );
    expect(readFileSync(file, "utf8")).toBe(source);
  });

  it("refuses an empty patch and unknown keys", async () => {
    const { bridge, handlers } = writeFixture();

    await expect(handlers.writeThemeToConfig({})).rejects.toThrow(
      /write_theme_to_config: expected at least one of mode, brand/,
    );
    await expect(
      handlers.writeThemeToConfig({ theme: "dark" }),
    ).rejects.toThrow(/write_theme_to_config: unknown key/);
    await expect(
      handlers.writeThemeToConfig({ mode: "system" }),
    ).rejects.toThrow(/write_theme_to_config\.mode/);
    expect(bridge.calls).toEqual([]);
  });

  it("refuses a non-literal config naming the property", async () => {
    const { handlers, file } = writeFixture(
      'const config = { title: "Site" };\nexport default config;\n',
    );

    await expect(handlers.writeThemeToConfig({ mode: "dark" })).rejects.toThrow(
      /cannot edit theme.*biac\.config\.ts/,
    );
    expect(readFileSync(file, "utf8")).toBe(
      'const config = { title: "Site" };\nexport default config;\n',
    );
  });
});
