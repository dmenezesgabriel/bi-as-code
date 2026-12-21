import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { consoleWebMcpTools } from "../console/console-webmcp-tools";
import { filtersWithRegion } from "../filters/filter-tool.fixture";
import { chromeWebMcpTools } from "./chrome-webmcp-tools";
import { filterWebMcpTools } from "./filter-webmcp-tools";
import {
  navigationPages,
  navigationWebMcpTools,
} from "./navigation-webmcp-tools";
import { searchWebMcpTools } from "./search-webmcp-tools";
import { createTableControlRegistry } from "./table-control-registry";
import { tableWebMcpTools } from "./table-webmcp-tools";
import {
  FakeChromeControl,
  FakeNavigationPort,
  FakeSearchPort,
  FakeTableControl,
} from "./webmcp.fixture";
import type { WebMcpTool } from "./webmcp-context";

/** The reader-facing WebMCP guide, read when a test asks so a missing page fails here. */
function readGuide(): string {
  return readFileSync(
    new URL("../../../../../docs/pages/ship/agent-webmcp.md", import.meta.url),
    "utf-8",
  );
}

/**
 * Every tool a mounted page registers, built from the fakes the unit tests
 * use. The console's three register only on its dev-only route, and the guide
 * documents them beside the tools every page lights up.
 */
function registeredTools(): readonly WebMcpTool[] {
  const registry = createTableControlRegistry();
  registry.register(new FakeTableControl("order_detail"));
  return [
    ...navigationWebMcpTools(
      new FakeNavigationPort(navigationPages(fixtureNavTree())),
    ),
    ...filterWebMcpTools(filtersWithRegion().filters),
    ...tableWebMcpTools(registry),
    ...chromeWebMcpTools(
      new FakeChromeControl({
        theme: "light",
        language: "en",
        languages: ["en", "fr"],
      }),
    ),
    ...searchWebMcpTools(new FakeSearchPort()),
    ...consoleWebMcpTools(() => undefined),
  ];
}

/** A sidebar with one root page, enough for the navigation factory. */
function fixtureNavTree() {
  return {
    rootPages: [{ name: "Home", href: "/" }],
    directories: [],
  };
}

/** The `| \`tool\` | input | returns |` rows of the guide's Tools table. */
function documentedToolNames(page: string): readonly string[] {
  const toolsSection = page.split("## Tools")[1] ?? "";
  const table = toolsSection.split("## ")[0] ?? "";
  return table.split("\n").flatMap((line) => {
    const match = /^\|\s*`([a-z_]+)`\s*\|/.exec(line);
    return match === null ? [] : [match[1]!];
  });
}

describe("the WebMCP guide", () => {
  it("documents every tool the page registers, and no tool it does not", () => {
    // Arrange
    const registered = registeredTools()
      .map((tool) => tool.name)
      .sort();

    // Act
    const documented = documentedToolNames(readGuide());

    // Assert
    expect([...documented].sort()).toEqual(registered);
  });

  it.each([
    [
      "document.modelContext",
      "names the API whose presence decides registration",
    ],
    [
      "no error is thrown and nothing is logged",
      "says a browser without WebMCP gets a page, not an error or a log",
    ],
    [
      "executeTool(",
      "calls a tool the way the WebMCP context exposes it, not a method on the tool",
    ],
  ])("mentions %s: %s", (phrase) => {
    // Arrange
    const page = readGuide();

    // Assert
    expect(page).toContain(phrase);
  });
});
