import { useEffect, useMemo, useRef } from "react";
import type { AgentThemeMode, PageChromeState } from "@contract/agent";
import {
  chromeWebMcpTools,
  type ChromeControlPort,
} from "./chrome-webmcp-tools";
import { registerWebMcpTools } from "./register-webmcp-tools";
import { getWebMcpContext } from "./webmcp-context";

/** The shell's live theme and language controls, as the tools read them. */
export interface ChromeControls {
  readonly theme: AgentThemeMode;
  readonly language: string | undefined;
  readonly languages: readonly string[];
  /** Switches the mode; answers with the mode the page resolves. */
  readonly setTheme: (mode: AgentThemeMode) => AgentThemeMode;
  readonly setLanguage: (language: string) => void;
}

/**
 * Registers the shell's chrome tools for as long as it is mounted: read the
 * page's theme and language, set the mode, and choose a declared language.
 * The port is stable while the latest state and callbacks reach it through a
 * ref, so a theme flip never re-registers; only a changed declared-language
 * list does, because the language tool's enum is closed to it. Without
 * `document.modelContext` the hook is inert and silent.
 *
 * @example
 * useWebMcpChromeTools({ theme, language, languages, setTheme, setLanguage });
 */
export function useWebMcpChromeTools(controls: ChromeControls): void {
  const latest = useRef(controls);
  useEffect(() => {
    latest.current = controls;
  });
  const port = useMemo<ChromeControlPort>(
    () => ({
      read: () => readChrome(latest.current),
      setTheme: (mode) => latest.current.setTheme(mode),
      setLanguage: (language) => latest.current.setLanguage(language),
    }),
    [],
  );
  const languages = controls.languages;
  useEffect(
    () => registerWebMcpTools(getWebMcpContext(), chromeWebMcpTools(port)),
    [port, languages],
  );
}

/** The readout every chrome tool answers with. */
function readChrome(controls: ChromeControls): PageChromeState {
  return {
    theme: controls.theme,
    ...(controls.language === undefined ? {} : { language: controls.language }),
    languages: controls.languages,
  };
}
