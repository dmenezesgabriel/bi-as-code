import type {
  AgentApplyThemeParams,
  AgentBrandTheme,
  AgentThemeMode,
  AgentThemeResult,
  AgentThemeRuntime,
  AgentThemeRuntimeParams,
} from "../contract/agent.js";
import {
  AGENT_THEME_APPLY_METHOD,
  AGENT_THEME_RUNTIME_METHOD,
} from "../contract/agent.js";
import type { AgentBridge } from "./agent-bridge.js";
import { ConfigFieldError } from "./biac-config-error.js";
import { brandCss } from "./brand-css.js";
import { readBrand } from "./brand-config.js";
import { SCALE_TOKEN, THEME_TOKEN_NAMES } from "./default-theme-tokens.js";
import { mergeBrandTheme, parseThemePatch } from "./theme-patch.js";
import type { BrandTheme, ProjectConfig } from "./types.js";

const ROOT_STYLE_TOKENS = [
  "--body-font",
  "--heading-font",
  "--code-font",
  "--radius",
  "font-size",
] as const;

/** Token names `get_theme` reads from the open document. */
const AGENT_THEME_TOKEN_NAMES: readonly string[] = [
  ...THEME_TOKEN_NAMES,
  SCALE_TOKEN,
  ...ROOT_STYLE_TOKENS,
];

/** The config fields the theme tools need. */
export type ThemeConfigSource = Pick<ProjectConfig, "theme" | "brand">;

/** Server-side implementations of the `get_theme` and `set_theme` tools. */
export interface ThemeToolHandlers {
  getTheme(): Promise<AgentThemeResult>;
  setTheme(params: unknown): Promise<AgentThemeResult>;
}

/**
 * Builds the dev MCP theme tools around the project config and browser
 * bridge. `set_theme` validates every brand patch on the server before one
 * browser call applies both mode and CSS; an invalid call changes nothing.
 *
 * @example
 * const tools = createThemeToolHandlers(() => context.getConfig(), bridge);
 * await tools.setTheme({ mode: "dark" });
 */
export function createThemeToolHandlers(
  getConfig: () => Promise<ThemeConfigSource>,
  bridge: AgentBridge,
): ThemeToolHandlers {
  return {
    async getTheme(): Promise<AgentThemeResult> {
      const [config, runtime] = await Promise.all([
        getConfig(),
        readRuntime(bridge, AGENT_THEME_TOKEN_NAMES),
      ]);
      return buildResult(config, runtime);
    },
    async setTheme(params: unknown): Promise<AgentThemeResult> {
      const patch = parseThemePatch(params);
      const [config, before] = await Promise.all([
        getConfig(),
        readRuntime(bridge, []),
      ]);
      const candidate = prepareBrand(config.brand, before, patch.brand);
      const after = await applyRuntime(bridge, patch.mode, candidate);
      return buildResult(config, after);
    },
  };
}

interface PreparedBrand {
  readonly brand?: AgentBrandTheme;
  readonly css?: string;
}

function prepareBrand(
  configBrand: BrandTheme,
  runtime: AgentThemeRuntime,
  patch: Record<string, unknown> | undefined,
): PreparedBrand {
  if (patch === undefined) return {};
  const merged = mergeBrandTheme(runtime.previewBrand ?? configBrand, patch);
  const brand = validateBrand(merged);
  return { brand, css: brandCss(brand) };
}

function validateBrand(raw: Record<string, unknown>): AgentBrandTheme {
  try {
    return readBrand({ brand: raw });
  } catch (error) {
    if (error instanceof ConfigFieldError) {
      throw new Error(`Invalid biac.config.ts — ${error.message}`);
    }
    throw error;
  }
}

async function readRuntime(
  bridge: AgentBridge,
  tokenNames: readonly string[],
): Promise<AgentThemeRuntime> {
  const params: AgentThemeRuntimeParams = { tokenNames };
  return bridge.request<AgentThemeRuntime>(AGENT_THEME_RUNTIME_METHOD, params);
}

async function applyRuntime(
  bridge: AgentBridge,
  mode: AgentThemeMode | undefined,
  prepared: PreparedBrand,
): Promise<AgentThemeRuntime> {
  const params: AgentApplyThemeParams = {
    ...(mode === undefined ? {} : { mode }),
    ...(prepared.brand === undefined
      ? {}
      : { brand: prepared.brand, css: prepared.css }),
    tokenNames: AGENT_THEME_TOKEN_NAMES,
  };
  return bridge.request<AgentThemeRuntime>(AGENT_THEME_APPLY_METHOD, params);
}

function buildResult(
  config: ThemeConfigSource,
  runtime: AgentThemeRuntime,
): AgentThemeResult {
  return {
    configMode: config.theme,
    resolvedMode: runtime.mode,
    configBrand: config.brand,
    effectiveBrand: runtime.previewBrand ?? config.brand,
    previewActive: runtime.previewActive,
    tokens: runtime.tokens,
  };
}
