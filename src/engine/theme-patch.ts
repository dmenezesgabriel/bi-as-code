import type { AgentThemeMode } from "../contract/agent.js";
import { isRecord } from "./config-shape.js";
import type { BrandTheme } from "./types.js";

const THEME_PATCH_SHAPE =
  'an object with optional fields { mode, brand } of "light" | "dark" and a brand object';
const BRAND_SHAPE =
  "an object with optional fields { colors, palette, scale, fonts, fontSize, radius }";

/** The parsed outer shape of a `set_theme` call before brand validation. */
export interface ParsedThemePatch {
  readonly mode?: AgentThemeMode;
  readonly brand?: Record<string, unknown>;
}

/**
 * Parses the outer `set_theme` parameters: only `mode` and `brand` are
 * accepted, and a mode is either runtime light or dark. Brand contents stay
 * raw so the config loader can validate the merged result and name its key
 * path exactly as `biac.config.ts` does.
 *
 * @example
 * parseThemePatch({ mode: "dark" }); // → { mode: "dark" }
 */
export function parseThemePatch(
  value: unknown,
  tool = "set_theme",
): ParsedThemePatch {
  if (!isRecord(value)) {
    throw new Error(
      `${tool}: expected ${THEME_PATCH_SHAPE}, got ${JSON.stringify(value)}`,
    );
  }
  rejectPatchKeys(value, tool);
  const mode = readMode(value.mode, tool);
  const brand = readBrandPatch(value.brand, tool);
  return {
    ...(mode === undefined ? {} : { mode }),
    ...(brand === undefined ? {} : { brand }),
  };
}

function rejectPatchKeys(value: Record<string, unknown>, tool: string): void {
  const unknown = Object.keys(value).find(
    (key) => key !== "mode" && key !== "brand",
  );
  if (unknown === undefined) return;
  throw new Error(
    `${tool}: unknown key "${unknown}", expected one of mode, brand`,
  );
}

function readMode(value: unknown, tool: string): AgentThemeMode | undefined {
  if (value === undefined) return undefined;
  if (value === "light" || value === "dark") return value;
  throw new Error(
    `${tool}.mode: expected "light" | "dark", got ${JSON.stringify(value)}`,
  );
}

function readBrandPatch(
  value: unknown,
  tool: string,
): Record<string, unknown> | undefined {
  if (value === undefined) return undefined;
  if (isRecord(value)) return value;
  throw new Error(
    `${tool}.brand: expected ${BRAND_SHAPE}, got ${JSON.stringify(value)}`,
  );
}

/**
 * Merges a partial brand patch over a validated base brand. Plain records
 * merge recursively, while arrays and scalars replace so a palette never
 * concatenates and a colour field can be updated key by key. Neither input
 * is mutated.
 *
 * @example
 * mergeBrandTheme(base, { colors: { primary: { light: "#2060a8" } } });
 * // retains base.colors.primary.dark
 */
export function mergeBrandTheme(
  base: BrandTheme,
  patch: Record<string, unknown>,
): Record<string, unknown> {
  return mergeRecords(base as unknown as Record<string, unknown>, patch);
}

function mergeRecords(
  base: Record<string, unknown>,
  patch: Record<string, unknown>,
): Record<string, unknown> {
  const merged: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(patch)) {
    merged[key] = mergeValue(base[key], value);
  }
  return merged;
}

function mergeValue(base: unknown, patch: unknown): unknown {
  if (isRecord(base) && isRecord(patch)) return mergeRecords(base, patch);
  if (Array.isArray(patch)) return [...patch];
  return patch;
}
