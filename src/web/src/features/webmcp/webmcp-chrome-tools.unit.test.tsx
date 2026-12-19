import { render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AgentThemeMode } from "@contract/agent";
import {
  callTool,
  expectToolsAbortedOnUnmount,
  mountedTools,
} from "./webmcp.dom-fixture";
import { useWebMcpChromeTools } from "./webmcp-chrome-tools";
import {
  FakeWebMcpContext,
  installWebMcpContext,
  uninstallWebMcpContext,
} from "./webmcp.fixture";

afterEach(uninstallWebMcpContext);

/** The shell's two hooks in miniature: state, and the port the tools read. */
function Harness({
  languages = ["en", "fr"],
}: {
  readonly languages?: readonly string[];
}) {
  const [theme, setTheme] = useState<AgentThemeMode>("light");
  const [language, setLanguage] = useState<string | undefined>("en");
  useWebMcpChromeTools({
    theme,
    language,
    languages,
    setTheme: (mode) => {
      setTheme(mode);
      return mode;
    },
    setLanguage,
  });
  return <p>{`${theme}:${language ?? "none"}`}</p>;
}

async function setup() {
  const context = new FakeWebMcpContext();
  installWebMcpContext(context);
  const view = render(<Harness />);
  return { context, view, tools: await mountedTools(context, 3) };
}

describe("useWebMcpChromeTools", () => {
  it("registers the chrome tools and aborts them on unmount", async () => {
    // Arrange
    const { context, view, tools } = await setup();

    // Assert
    expect(tools.map((tool) => tool.name)).toEqual([
      "read_chrome",
      "set_theme",
      "set_language",
    ]);
    expectToolsAbortedOnUnmount(context, view.unmount);
  });

  it("drives the rendered shell through the same state a click sets", async () => {
    // Arrange
    const { tools } = await setup();

    // Act
    await callTool(tools, "set_theme", { mode: "dark" });
    await callTool(tools, "set_language", { language: "fr" });

    // Assert
    expect(screen.getByText("dark:fr")).toBeInTheDocument();
    expect(await callTool(tools, "read_chrome", {})).toEqual({
      theme: "dark",
      language: "fr",
      languages: ["en", "fr"],
    });
  });

  it("re-registers when the declared languages change so the enum follows", async () => {
    // Arrange
    const { context, view } = await setup();

    // Act
    view.rerender(<Harness languages={["en"]} />);

    // Assert
    await waitFor(() => expect(context.registrations).toHaveLength(5));
    expect(
      context.registrations.slice(3).map((entry) => entry.tool.name),
    ).toEqual(["read_chrome", "set_theme"]);
    expect(context.registrations[0]?.signal?.aborted).toBe(true);
  });

  it("is silent and inert where the browser has no WebMCP", () => {
    // Arrange
    installWebMcpContext(undefined);
    const log = vi.spyOn(console, "error");

    // Act
    render(<Harness />);

    // Assert
    expect(screen.getByText("light:en")).toBeInTheDocument();
    expect(log).not.toHaveBeenCalled();
  });
});
