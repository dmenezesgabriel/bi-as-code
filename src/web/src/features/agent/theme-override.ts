import { useSyncExternalStore } from "react";
import type {
  AgentBrandTheme,
  AgentThemeMode,
  AgentThemeRuntime,
} from "@contract/agent";
import { applyTheme } from "../chrome/theme";

/** One validated preview update; omitted fields keep their current value. */
export interface AgentThemeUpdate {
  readonly mode?: AgentThemeMode;
  readonly brand?: AgentBrandTheme;
  readonly css?: string;
}

interface ThemeOverrideState {
  readonly mode?: AgentThemeMode;
  readonly brand?: AgentBrandTheme;
  readonly css?: string;
}

const EMPTY: ThemeOverrideState = {};
let current: ThemeOverrideState = EMPTY;
const listeners = new Set<() => void>();

/**
 * Applies one server-validated theme preview to the open document: mode
 * through `applyTheme` (never the stored-preference writer), brand CSS kept
 * only in module memory so a reload restores the disk config.
 *
 * @example
 * applyAgentTheme({ mode: "dark"}); // flips the page without touching localStorage
 */
export function applyAgentTheme(update: AgentThemeUpdate): void {
  const next: ThemeOverrideState = {
    ...current,
    ...(update.mode === undefined ? {} : { mode: update.mode }),
    ...(update.brand === undefined
      ? {}
      : { brand: update.brand, css: update.css ?? "" }),
  };
  current = next;
  if (update.mode !== undefined) applyTheme(update.mode);
  notify();
}

/** Drops the transient preview state; a reload does the same naturally. */
export function clearAgentTheme(): void {
  current = EMPTY;
  notify();
}

/** Current brand override CSS, empty when no brand preview is active. */
function getAgentThemeCss(): string {
  return current.css ?? "";
}

/** Current runtime mode override, undefined when the document's theme stands. */
function getAgentThemeMode(): AgentThemeMode | undefined {
  return current.mode;
}

/**
 * Subscribes to transient preview changes.
 *
 * @example
 * const unsubscribe = subscribeAgentTheme(() => rerender());
 */
function subscribeAgentTheme(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** React snapshot of the transient mode override. */
export function useAgentThemeMode(): AgentThemeMode | undefined {
  return useSyncExternalStore(
    subscribeAgentTheme,
    getAgentThemeMode,
    () => undefined,
  );
}

/** React snapshot of the transient brand CSS. */
export function useAgentThemeCss(): string {
  return useSyncExternalStore(subscribeAgentTheme, getAgentThemeCss, () => "");
}

/**
 * Reads the open document's resolved mode, preview flag, preview brand and
 * the requested computed token values.
 *
 * @example
 * readAgentThemeRuntime(["--primary"]); // { mode: "light", tokens: { "--primary": "#1c1917" }, … }
 */
export function readAgentThemeRuntime(
  tokenNames: readonly string[],
): AgentThemeRuntime {
  const root = document.documentElement;
  const mode: AgentThemeMode = root.classList.contains("dark")
    ? "dark"
    : "light";
  const style = getComputedStyle(root);
  const tokens: Record<string, string> = {};
  for (const name of tokenNames) {
    tokens[name] = style.getPropertyValue(name).trim();
  }
  return {
    mode,
    previewActive: current.mode !== undefined || current.brand !== undefined,
    ...(current.brand === undefined ? {} : { previewBrand: current.brand }),
    tokens,
  };
}

function notify(): void {
  for (const listener of listeners) listener();
}
