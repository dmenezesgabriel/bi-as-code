import { useEffect, useState } from "react";
import type { BiacConfig } from "virtual:biac-config";
import { useAgentThemeMode } from "../agent/theme-override";
import {
  applyTheme,
  readStoredTheme,
  resolveTheme,
  writeStoredTheme,
  type ThemeMode,
} from "./theme";
import { useMediaQuery } from "./use-media-query";

const SYSTEM_DARK_QUERY = "(prefers-color-scheme: dark)";

/**
 * The resolved theme plus the user's toggle. State is the stored override —
 * null means "follow the `biac.config.ts` default", and a `"system"`
 * default keeps following `prefers-color-scheme` live. The mode is applied
 * to the document root on mount and on every change; the inline script in
 * index.html already applied the pre-paint choice, so the effect only
 * reasserts it.
 *
 * `choose` picks a mode explicitly, the way the header toggle reaches one
 * by flipping; it answers with the mode the page shows once the change
 * commits, so a live agent preview that holds the document keeps its say.
 *
 * @example
 * const { mode, toggle, choose } = useTheme(site.theme);
 * <ThemeToggle mode={mode} onToggle={toggle} />
 */
export function useTheme(configTheme: BiacConfig["theme"]): {
  mode: ThemeMode;
  toggle: () => void;
  choose: (mode: ThemeMode) => ThemeMode;
} {
  const systemDark = useMediaQuery(SYSTEM_DARK_QUERY);
  const [stored, setStored] = useState<ThemeMode | null>(readStoredTheme);
  const override = useAgentThemeMode();
  const mode = override ?? resolveTheme(configTheme, stored, systemDark);

  useEffect(() => applyTheme(mode), [mode]);

  function choose(next: ThemeMode): ThemeMode {
    setStored(next);
    writeStoredTheme(next);
    return override ?? next;
  }

  function toggle() {
    choose(mode === "dark" ? "light" : "dark");
  }

  return { mode, toggle, choose };
}
