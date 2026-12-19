import { render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { WebMcpNavigationTools } from "./webmcp-navigation-tools";
import {
  FakeNavigationPort,
  FakeWebMcpContext,
  expectAbsentWebMcpIsSilent,
  installWebMcpContext,
  uninstallWebMcpContext,
} from "./webmcp.fixture";

afterEach(uninstallWebMcpContext);

describe("WebMcpNavigationTools", () => {
  it("registers the mounted router's navigation tools and disposes them on unmount", async () => {
    const context = new FakeWebMcpContext();
    installWebMcpContext(context);
    const port = new FakeNavigationPort();
    const view = render(<WebMcpNavigationTools port={port} />);

    await waitFor(() => expect(context.registrations).toHaveLength(3));
    expect(context.registrations.map((entry) => entry.tool.name)).toEqual([
      "list_pages",
      "open_page",
      "reload_page",
    ]);
    const open = context.registrations.find(
      (entry) => entry.tool.name === "open_page",
    );
    await open?.tool.execute({ route: "/regional-orders" });
    expect(port.navigated).toEqual(["/regional-orders"]);

    const signal = open?.signal;
    view.unmount();
    expect(signal?.aborted).toBe(true);
  });

  it("renders nothing and logs nothing when WebMCP is absent", () => {
    expectAbsentWebMcpIsSilent(() =>
      render(<WebMcpNavigationTools port={new FakeNavigationPort()} />),
    );
  });
});
