import { useAgentThemeCss } from "./theme-override";

/**
 * Mounts the one transient override stylesheet before the routed page, so
 * the cascade order is project brand, agent preview, then page brand.
 *
 * @example
 * <ThemeModeProvider mode={theme.mode}><AgentThemeStyle />…</ThemeModeProvider>
 */
export function AgentThemeStyle() {
  const css = useAgentThemeCss();
  if (css === "") return null;
  return <style data-biac-agent-theme="">{css}</style>;
}
