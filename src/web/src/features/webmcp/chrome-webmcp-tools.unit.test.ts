import { describe, expect, it } from "vitest";
import type { AgentThemeMode, PageChromeState } from "@contract/agent";
import {
  READ_CHROME_TOOL,
  SET_LANGUAGE_TOOL,
  SET_THEME_TOOL,
} from "@contract/page-controls";
import {
  chromeWebMcpTools,
  type ChromeControlPort,
} from "./chrome-webmcp-tools";
import { FakeChromeControl, toolNamed } from "./webmcp.fixture";

const BILINGUAL: PageChromeState = {
  theme: "light",
  language: "en",
  languages: ["en", "fr"],
};

function setup(
  readout: PageChromeState = BILINGUAL,
  resolved?: AgentThemeMode,
) {
  const port = new FakeChromeControl(readout, resolved);
  return { port, tools: chromeWebMcpTools(port) };
}

describe("chromeWebMcpTools", () => {
  it("serves the shared definitions biac dev does not advertise", () => {
    // Arrange
    const { tools } = setup();

    // Assert
    expect(tools.map((tool) => tool.name)).toEqual([
      "read_chrome",
      "set_theme",
      "set_language",
    ]);
    expect(tools[0]).toMatchObject(READ_CHROME_TOOL);
    expect(tools[1]).toMatchObject(SET_THEME_TOOL);
    expect(tools[2]).toMatchObject(SET_LANGUAGE_TOOL);
  });

  it("reads the page's theme, language and declared languages", async () => {
    // Arrange
    const { tools } = setup();

    // Act
    const read = await toolNamed(tools, "read_chrome").execute({});

    // Assert
    expect(read).toEqual(BILINGUAL);
  });

  it("sets the theme as the toggle does and answers with the resolved mode", async () => {
    // Arrange
    const { port, tools } = setup();

    // Act
    const applied = await toolNamed(tools, "set_theme").execute({
      mode: "dark",
    });

    // Assert
    expect(port.themeCalls).toEqual(["dark"]);
    expect(applied).toEqual({ ...BILINGUAL, theme: "dark" });
  });

  it("answers with the mode the page resolves, not the requested one", async () => {
    // Arrange: a dev preview override holds light while the request asks dark.
    const { port, tools } = setup(BILINGUAL, "light");

    // Act
    const applied = await toolNamed(tools, "set_theme").execute({
      mode: "dark",
    });

    // Assert
    expect(port.themeCalls).toEqual(["dark"]);
    expect(applied).toMatchObject({ theme: "light" });
  });

  it("refuses a theme mode that is not light or dark", () => {
    // Arrange
    const { port, tools } = setup();

    // Act / Assert
    expect(() =>
      toolNamed(tools, "set_theme").execute({ mode: "system" }),
    ).toThrow(/set_theme mode "system"; expected one of "light", "dark"/);
    expect(port.themeCalls).toEqual([]);
  });

  it("chooses a declared language as the menu does and answers with it", async () => {
    // Arrange
    const { port, tools } = setup();

    // Act
    const chosen = await toolNamed(tools, "set_language").execute({
      language: "fr",
    });

    // Assert
    expect(port.languageCalls).toEqual(["fr"]);
    expect(chosen).toEqual({ ...BILINGUAL, language: "fr" });
  });

  it("refuses a language the project does not declare, naming the declared ones", () => {
    // Arrange
    const { port, tools } = setup();

    // Act / Assert
    expect(() =>
      toolNamed(tools, "set_language").execute({ language: "de" }),
    ).toThrow(/set_language language "de"; expected one of "en", "fr"/);
    expect(port.languageCalls).toEqual([]);
  });

  it("offers no language tool where the menu would hide", () => {
    // Arrange
    const single = setup({ ...BILINGUAL, languages: ["en"] });

    // Assert
    expect(single.tools.map((tool) => tool.name)).toEqual([
      "read_chrome",
      "set_theme",
    ]);
  });

  it("still reads and sets the theme where the project declares no language", async () => {
    // Arrange
    const { port, tools } = setup({
      theme: "light",
      languages: [],
    });

    // Act
    const read = await toolNamed(tools, "read_chrome").execute({});
    const applied = await toolNamed(tools, "set_theme").execute({
      mode: "dark",
    });

    // Assert
    expect(read).toEqual({ theme: "light", languages: [] });
    expect(applied).toEqual({ theme: "dark", languages: [] });
    expect(port.themeCalls).toEqual(["dark"]);
  });
});

describe("chromeWebMcpTools over a port that records nothing else", () => {
  it("reads without touching either mutator", () => {
    // Arrange
    const calls: string[] = [];
    const port: ChromeControlPort = {
      read: () => {
        calls.push("read");
        return BILINGUAL;
      },
      setTheme: (mode) => {
        calls.push(`setTheme:${mode}`);
        return mode;
      },
      setLanguage: (language) => {
        calls.push(`setLanguage:${language}`);
      },
    };

    // Act
    chromeWebMcpTools(port)[0]?.execute({});

    // Assert
    expect(calls.filter((call) => call !== "read")).toEqual([]);
  });
});
