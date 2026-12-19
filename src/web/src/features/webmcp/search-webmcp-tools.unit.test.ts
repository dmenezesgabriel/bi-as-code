import { describe, expect, it } from "vitest";
import { SEARCH_PAGES_TOOL } from "@contract/page-controls";
import { searchWebMcpTools } from "./search-webmcp-tools";
import { FakeSearchPort, toolNamed } from "./webmcp.fixture";

describe("searchWebMcpTools", () => {
  it("registers exactly the shared search_pages definition", () => {
    // Arrange
    const tools = searchWebMcpTools(new FakeSearchPort());

    // Assert
    expect(tools).toHaveLength(1);
    const tool = toolNamed(tools, "search_pages");
    expect(tool.description).toBe(SEARCH_PAGES_TOOL.description);
    expect(tool.inputSchema).toEqual(SEARCH_PAGES_TOOL.inputSchema);
  });

  it("answers the query with the box's ranked matches as routes", async () => {
    // Arrange
    const port = new FakeSearchPort([
      { id: "/nested/allocation", title: "Allocation" },
      { id: "/weekly-orders", title: "Weekly orders" },
    ]);
    const tool = toolNamed(searchWebMcpTools(port), "search_pages");

    // Act
    const answer = await tool.execute({ query: "fulfilment" });

    // Assert
    expect(answer).toEqual({
      query: "fulfilment",
      results: [
        { route: "/nested/allocation", title: "Allocation" },
        { route: "/weekly-orders", title: "Weekly orders" },
      ],
    });
    expect(port.queries).toEqual(["fulfilment"]);
  });

  it("types the exact blank text that clears the box", async () => {
    // Arrange
    const port = new FakeSearchPort();
    const tool = toolNamed(searchWebMcpTools(port), "search_pages");

    // Act
    const answer = await tool.execute({ query: "" });

    // Assert
    expect(answer).toEqual({ query: "", results: [] });
    expect(port.queries).toEqual([""]);
  });

  it("refuses params its schema does not admit, without typing anything", async () => {
    // Arrange
    const port = new FakeSearchPort();
    const tool = toolNamed(searchWebMcpTools(port), "search_pages");

    // Act / Assert
    await expect(tool.execute({})).rejects.toThrow(
      /search_pages query undefined; expected a string/,
    );
    await expect(tool.execute({ query: "a", where: "/" })).rejects.toThrow(
      /search_pages.*"where"/,
    );
    expect(port.queries).toEqual([]);
  });

  it("answers with the port's failure instead of a false empty list", async () => {
    // Arrange
    const port = new FakeSearchPort();
    port.fail(new Error("Site search is unavailable: documents failed"));
    const tool = toolNamed(searchWebMcpTools(port), "search_pages");

    // Act / Assert
    await expect(tool.execute({ query: "weekly" })).rejects.toThrow(
      /Site search is unavailable/,
    );
  });
});
