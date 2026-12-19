import { flushSync } from "react-dom";
import type {
  AgentBrandTheme,
  AgentThemeMode,
  AgentThemeRuntime,
} from "@contract/agent";
import {
  AGENT_THEME_APPLY_METHOD,
  AGENT_THEME_RUNTIME_METHOD,
} from "@contract/agent";
import type { AgentBridgeHandlers } from "./agent-bridge";
import {
  applyAgentTheme,
  readAgentThemeRuntime,
  type AgentThemeUpdate,
} from "./theme-override";

interface ParsedRuntimeParams {
  readonly tokenNames: readonly string[];
}

interface ParsedApplyParams extends ParsedRuntimeParams {
  readonly update: AgentThemeUpdate;
}

/**
 * Browser handlers for the theme bridge methods. The server has already
 * validated brand values; these parsers guard the bridge boundary and apply
 * the preview synchronously so a following token read sees the result.
 *
 * @example
 * installAgentBridge(hot, { ...pageControlHandlers(), ...themeHandlers() });
 */
export function themeHandlers(): AgentBridgeHandlers {
  return {
    [AGENT_THEME_RUNTIME_METHOD]: (params) =>
      readRuntime(parseRuntimeParams(params)),
    [AGENT_THEME_APPLY_METHOD]: (params) =>
      applyPreview(parseApplyParams(params)),
  };
}

function readRuntime(params: ParsedRuntimeParams): AgentThemeRuntime {
  return readAgentThemeRuntime(params.tokenNames);
}

function applyPreview(params: ParsedApplyParams): AgentThemeRuntime {
  flushSync(() => applyAgentTheme(params.update));
  return readAgentThemeRuntime(params.tokenNames);
}

function parseRuntimeParams(value: unknown): ParsedRuntimeParams {
  const record = requireRecord(value, "read_theme");
  return { tokenNames: parseTokenNames(record.tokenNames) };
}

function parseApplyParams(value: unknown): ParsedApplyParams {
  const record = requireRecord(value, "apply_theme");
  const mode = parseMode(record.mode);
  const update = parseUpdate(record, mode);
  return { update, tokenNames: parseTokenNames(record.tokenNames) };
}

function requireRecord(
  value: unknown,
  method: string,
): Record<string, unknown> {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  throw new Error(
    `${method}: expected an object, got ${JSON.stringify(value)}`,
  );
}

function parseTokenNames(value: unknown): readonly string[] {
  if (
    Array.isArray(value) &&
    value.every((entry) => typeof entry === "string")
  ) {
    return value;
  }
  throw new Error(
    `theme tokenNames: expected an array of strings, got ${JSON.stringify(value)}`,
  );
}

function parseMode(value: unknown): AgentThemeMode | undefined {
  if (value === undefined) return undefined;
  if (value === "light" || value === "dark") return value;
  throw new Error(
    `apply_theme.mode: expected "light" | "dark", got ${JSON.stringify(value)}`,
  );
}

function parseUpdate(
  record: Record<string, unknown>,
  mode: AgentThemeMode | undefined,
): AgentThemeUpdate {
  const brand = parseBrandPair(record.brand, record.css);
  return {
    ...(mode === undefined ? {} : { mode }),
    ...(brand === undefined ? {} : brand),
  };
}

function parseBrandPair(
  brand: unknown,
  css: unknown,
): Pick<AgentThemeUpdate, "brand" | "css"> | undefined {
  if (brand === undefined && css === undefined) return undefined;
  if (typeof brand !== "object" || brand === null || Array.isArray(brand)) {
    throw new Error(
      `apply_theme: brand and css must travel together; brand expected an object, got ${JSON.stringify(brand)}`,
    );
  }
  if (typeof css !== "string") {
    throw new Error(
      `apply_theme: brand and css must travel together; css expected a string, got ${JSON.stringify(css)}`,
    );
  }
  return { brand: brand as AgentBrandTheme, css };
}
