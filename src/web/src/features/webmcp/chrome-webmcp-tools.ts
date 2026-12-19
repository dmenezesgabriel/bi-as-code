import type { AgentThemeMode, PageChromeState } from "@contract/agent";
import type { PageControlToolDefinition } from "@contract/page-controls";
import {
  READ_CHROME_TOOL,
  SET_LANGUAGE_TOOL,
  SET_THEME_TOOL,
  parsePageControlParams,
} from "@contract/page-controls";
import type { WebMcpTool } from "./webmcp-context";

/** What the shell's theme and language hooks expose to the browser tools. */
export interface ChromeControlPort {
  read(): PageChromeState;
  /** Switches the mode; returns the mode the page shows once React commits. */
  setTheme(mode: AgentThemeMode): AgentThemeMode;
  setLanguage(language: string): void;
}

/**
 * The WebMCP tools for the shell's reader-facing settings: read the applied
 * theme mode and page language, switch the mode the header's toggle switches,
 * and choose a language the header's menu offers. The language tool exists
 * only where the menu does — with two or more declared languages — and its
 * input is closed to the declared list.
 *
 * @example
 * const tools = chromeWebMcpTools(port);
 * await tools[1].execute({ mode: "dark" });
 */
export function chromeWebMcpTools(
  port: ChromeControlPort,
): readonly WebMcpTool[] {
  const tools: WebMcpTool[] = [
    { ...READ_CHROME_TOOL, execute: (): PageChromeState => port.read() },
    { ...SET_THEME_TOOL, execute: (input) => setTheme(port, input) },
  ];
  const languages = port.read().languages;
  if (languages.length < 2) return tools;
  const chooseLanguage = languageTool(languages);
  return [
    ...tools,
    {
      ...chooseLanguage,
      execute: (input) => setLanguage(port, chooseLanguage, input),
    },
  ];
}

function setTheme(
  port: ChromeControlPort,
  input: Readonly<Record<string, unknown>>,
): PageChromeState {
  const { mode } = parsePageControlParams(SET_THEME_TOOL, input);
  return { ...port.read(), theme: port.setTheme(mode) };
}

function setLanguage(
  port: ChromeControlPort,
  tool: ReturnType<typeof languageTool>,
  input: Readonly<Record<string, unknown>>,
): PageChromeState {
  const { language } = parsePageControlParams(tool, input);
  port.setLanguage(language);
  return { ...port.read(), language };
}

/** The shared language definition closed to the declared languages. */
function languageTool(languages: readonly string[]) {
  return {
    ...SET_LANGUAGE_TOOL,
    inputSchema: {
      ...SET_LANGUAGE_TOOL.inputSchema,
      properties: {
        language: {
          ...SET_LANGUAGE_TOOL.inputSchema.properties.language,
          enum: languages,
        },
      },
    },
  } as const satisfies PageControlToolDefinition;
}
