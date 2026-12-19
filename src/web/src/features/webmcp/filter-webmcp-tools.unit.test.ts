import { describe, expect, it } from "vitest";
import { filtersWithRegion as fixtures } from "../filters/filter-tool.fixture";
import { filterWebMcpTools } from "./filter-webmcp-tools";
import type { WebMcpTool } from "./webmcp-context";

function toolNamed(tools: readonly WebMcpTool[], name: string): WebMcpTool {
  const tool = tools.find((candidate) => candidate.name === name);
  if (tool === undefined) throw new Error(`missing tool ${name}`);
  return tool;
}

describe("filterWebMcpTools", () => {
  it("exposes list, set, clear and reset filter tools with their shared schemas", () => {
    const { filters } = fixtures();

    const tools = filterWebMcpTools(filters);

    expect(tools.map((tool) => tool.name)).toEqual([
      "list_filters",
      "set_filter",
      "clear_filter",
      "reset_filters",
    ]);
    expect(toolNamed(tools, "set_filter").inputSchema).toEqual({
      type: "object",
      properties: {
        id: {
          type: "string",
          description: "Filter or input id from list_filters",
        },
        value: {
          type: "string",
          description:
            'Value in its URL-param string form, for example "West" or "last 7 days"',
        },
      },
      required: ["id", "value"],
      additionalProperties: false,
    });
  });

  it("lists filters with their serialized values and applied state", async () => {
    const { filters } = fixtures();
    const list = toolNamed(filterWebMcpTools(filters), "list_filters");

    expect(await list.execute({})).toEqual({
      filters: [
        { id: "region", serializedValue: "West", applied: true },
        { id: "span", serializedValue: "7", applied: true },
      ],
    });
  });

  it("sets a filter through the mounted collection and reports the new state", async () => {
    const { filters, port } = fixtures();
    const set = toolNamed(filterWebMcpTools(filters), "set_filter");

    expect(await set.execute({ id: "region", value: "East" })).toEqual({
      filters: [
        { id: "region", serializedValue: "East", applied: true },
        { id: "span", serializedValue: "7", applied: true },
      ],
    });
    expect(filters.get("region")?.value).toBe("East");
    expect(port.read()?.searchParams.get("region")).toBe("East");
  });

  it("clears one filter and resets every filter through their tools", async () => {
    const { filters, port } = fixtures();
    const tools = filterWebMcpTools(filters);

    expect(
      await toolNamed(tools, "clear_filter").execute({ id: "region" }),
    ).toEqual({
      filters: [
        { id: "region", applied: false },
        { id: "span", serializedValue: "7", applied: true },
      ],
    });
    expect(await toolNamed(tools, "reset_filters").execute({})).toEqual({
      filters: [
        { id: "region", applied: false },
        { id: "span", applied: false },
      ],
    });
    expect(port.read()?.searchParams.toString()).toBe("");
  });
});
