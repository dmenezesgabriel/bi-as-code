import { act, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { PageLanguageProvider } from "../chrome/page-language";
import { renderWithRouter } from "../chrome/router-harness";
import { callTool, mountedTools } from "../webmcp/webmcp.dom-fixture";
import {
  FakeWebMcpContext,
  installWebMcpContext,
  uninstallWebMcpContext,
  toolNamed,
} from "../webmcp/webmcp.fixture";
import {
  FakeSearchDocuments,
  SAMPLE_SEARCH_PAGES as PAGES,
} from "./fake-search-documents";
import { SiteSearch } from "./site-search";

const PATHS = ["/", "/weekly-orders", "/weekly-review", "/nested/allocation"];

// The index waits on its own code-split chunk as well as the documents;
// importing it up front leaves only the timing the fake controls.
beforeAll(() => import("./page-index"));

afterEach(uninstallWebMcpContext);

async function mountedSearch(
  documents: FakeSearchDocuments,
  language?: string,
) {
  const context = new FakeWebMcpContext();
  installWebMcpContext(context);
  const onSearchingChange = vi.fn();
  await renderWithRouter(
    <PageLanguageProvider language={language}>
      <SiteSearch
        loadDocuments={documents.load}
        onNavigate={vi.fn()}
        onReveal={vi.fn()}
        onSearchingChange={onSearchingChange}
      />
    </PageLanguageProvider>,
    PATHS,
    "/",
  );
  return {
    context,
    onSearchingChange,
    tools: await mountedTools(context, 1),
    box: screen.getByRole("combobox", { name: "Search pages" }),
  };
}

function optionNames(): string[] {
  return screen
    .queryAllByRole("option")
    .map((option) => option.textContent ?? "");
}

describe("SiteSearch — search_pages tool", () => {
  it("registers search_pages for as long as the box is mounted", async () => {
    // Arrange / Act
    const { tools } = await mountedSearch(
      new FakeSearchDocuments(PAGES, { held: false }),
    );

    // Assert
    expect(tools.map((tool) => tool.name)).toEqual(["search_pages"]);
  });

  it("types the query into the box and answers its ranked matches", async () => {
    // Arrange
    const { tools, box, onSearchingChange } = await mountedSearch(
      new FakeSearchDocuments(PAGES, { held: false }),
    );

    // Act
    const answer = await callTool(tools, "search_pages", {
      query: "fulfilment",
    });

    // Assert
    expect(answer).toEqual({
      query: "fulfilment",
      results: [{ route: "/nested/allocation", title: "Allocation" }],
    });
    expect(box).toHaveValue("fulfilment");
    expect(optionNames()).toEqual(["Allocation"]);
    expect(screen.getByRole("status")).toHaveTextContent("1 result");
    expect(onSearchingChange).toHaveBeenLastCalledWith(true);
  });

  it("clears the box and its results for a blank query, without loading", async () => {
    // Arrange
    const documents = new FakeSearchDocuments(PAGES, { held: false });
    const { tools, box, onSearchingChange } = await mountedSearch(documents);
    await callTool(tools, "search_pages", { query: "weekly" });

    // Act
    const answer = await callTool(tools, "search_pages", { query: "" });

    // Assert
    expect(answer).toEqual({ query: "", results: [] });
    expect(box).toHaveValue("");
    expect(optionNames()).toEqual([]);
    expect(onSearchingChange).toHaveBeenLastCalledWith(false);
    expect(documents.loadCount).toBe(1);
  });

  it("loads nothing for a blank query on an untouched box", async () => {
    // Arrange
    const documents = new FakeSearchDocuments(PAGES);
    const { tools } = await mountedSearch(documents);

    // Act
    const answer = await callTool(tools, "search_pages", { query: "" });

    // Assert
    expect(answer).toEqual({ query: "", results: [] });
    expect(documents.loadCount).toBe(0);
  });

  it("rejects with the status line's truth when the documents fail", async () => {
    // Arrange
    const documents = new FakeSearchDocuments(PAGES);
    const { tools } = await mountedSearch(documents);

    // Act / Assert
    await act(async () => {
      const call = toolNamed(tools, "search_pages").execute({
        query: "weekly",
      });
      documents.fail();
      await expect(call).rejects.toThrow(/Site search is unavailable/);
    });
    expect(screen.getByText("Search is unavailable")).toBeInTheDocument();
  });
});
