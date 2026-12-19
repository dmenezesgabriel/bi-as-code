import { render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { PageSearchResult } from "../search/types";
import { useWebMcpSearchTools } from "./webmcp-search-tools";
import {
  callTool,
  expectToolsAbortedOnUnmount,
  mountedTools,
} from "./webmcp.dom-fixture";
import {
  FakeWebMcpContext,
  expectAbsentWebMcpIsSilent,
  installWebMcpContext,
  uninstallWebMcpContext,
} from "./webmcp.fixture";

afterEach(uninstallWebMcpContext);

/** A mounted search box in miniature: nothing rendered, one search port. */
function Harness({
  search,
}: {
  readonly search: (text: string) => Promise<readonly PageSearchResult[]>;
}) {
  useWebMcpSearchTools(search);
  return null;
}

describe("useWebMcpSearchTools", () => {
  it("registers search_pages and aborts it on unmount", async () => {
    // Arrange
    const context = new FakeWebMcpContext();
    installWebMcpContext(context);

    // Act
    const view = render(<Harness search={async () => []} />);
    const tools = await mountedTools(context, 1);

    // Assert
    expect(tools.map((tool) => tool.name)).toEqual(["search_pages"]);
    expectToolsAbortedOnUnmount(context, view.unmount);
  });

  it("keeps one registration and types through the newest search", async () => {
    // Arrange
    const context = new FakeWebMcpContext();
    installWebMcpContext(context);
    const first: string[] = [];
    const second: string[] = [];
    const view = render(
      <Harness
        search={async (text) => {
          first.push(text);
          return [];
        }}
      />,
    );
    const tools = await mountedTools(context, 1);

    // Act
    view.rerender(
      <Harness
        search={async (text) => {
          second.push(text);
          return [{ id: "/nested/allocation", title: "Allocation" }];
        }}
      />,
    );
    const answer = await callTool(tools, "search_pages", { query: "fulfil" });

    // Assert
    expect(context.registrations).toHaveLength(1);
    expect(first).toEqual([]);
    expect(second).toEqual(["fulfil"]);
    expect(answer).toEqual({
      query: "fulfil",
      results: [{ route: "/nested/allocation", title: "Allocation" }],
    });
  });

  it("is inert and silent without a WebMCP context", () => {
    expectAbsentWebMcpIsSilent(() =>
      render(<Harness search={async () => []} />),
    );
  });
});
