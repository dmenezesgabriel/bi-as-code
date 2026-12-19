import { useEffect } from "react";
import { render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { FakeFilterUrlPort } from "../filters/fake-url-port";
import {
  FiltersProvider,
  usePageFilters,
} from "../filters/page-filters-context";
import { WebMcpFilterTools } from "./webmcp-filter-tools";
import type { WebMcpContext, WebMcpTool } from "./webmcp-context";

class FakeWebMcpContext implements WebMcpContext {
  readonly registrations: {
    tool: WebMcpTool;
    signal: AbortSignal | undefined;
  }[] = [];

  registerTool(
    tool: WebMcpTool,
    options?: { readonly signal?: AbortSignal },
  ): Promise<void> {
    this.registrations.push({ tool, signal: options?.signal });
    return Promise.resolve();
  }
}

function SeedRegion() {
  const filters = usePageFilters();
  useEffect(() => {
    filters?.ensure("region");
  }, [filters]);
  return null;
}

function installContext(context: WebMcpContext | undefined): void {
  Object.defineProperty(document, "modelContext", {
    configurable: true,
    value: context,
  });
}

afterEach(() => {
  Reflect.deleteProperty(document, "modelContext");
});

describe("WebMcpFilterTools", () => {
  it("registers the mounted filter tools and disposes them on unmount", async () => {
    const context = new FakeWebMcpContext();
    installContext(context);
    const port = new FakeFilterUrlPort("?");
    const view = render(
      <FiltersProvider port={port}>
        <SeedRegion />
        <WebMcpFilterTools />
      </FiltersProvider>,
    );

    await waitFor(() => expect(context.registrations).toHaveLength(4));
    const set = context.registrations.find(
      (entry) => entry.tool.name === "set_filter",
    );
    await set?.tool.execute({ id: "region", value: "West" });
    expect(port.read()?.searchParams.get("region")).toBe("West");

    const signal = set?.signal;
    view.unmount();
    expect(signal?.aborted).toBe(true);
  });

  it("renders nothing and logs nothing when WebMCP is absent", () => {
    installContext(undefined);
    const log = console.error;
    const messages: unknown[][] = [];
    console.error = (...args: unknown[]) => messages.push(args);
    try {
      const view = render(
        <FiltersProvider port={new FakeFilterUrlPort()}>
          <WebMcpFilterTools />
        </FiltersProvider>,
      );
      expect(view.container.innerHTML).toBe("");
      expect(messages).toEqual([]);
    } finally {
      console.error = log;
    }
  });
});
