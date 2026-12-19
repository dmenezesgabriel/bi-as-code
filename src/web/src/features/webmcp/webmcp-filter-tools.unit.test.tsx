import { useEffect } from "react";
import { render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { FakeFilterUrlPort } from "../filters/fake-url-port";
import {
  FiltersProvider,
  usePageFilters,
} from "../filters/page-filters-context";
import { WebMcpFilterTools } from "./webmcp-filter-tools";
import {
  FakeWebMcpContext,
  expectAbsentWebMcpIsSilent,
  installWebMcpContext,
  uninstallWebMcpContext,
} from "./webmcp.fixture";

function SeedRegion() {
  const filters = usePageFilters();
  useEffect(() => {
    filters?.ensure("region");
  }, [filters]);
  return null;
}

afterEach(uninstallWebMcpContext);

describe("WebMcpFilterTools", () => {
  it("registers the mounted filter tools and disposes them on unmount", async () => {
    const context = new FakeWebMcpContext();
    installWebMcpContext(context);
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
    expectAbsentWebMcpIsSilent(() =>
      render(
        <FiltersProvider port={new FakeFilterUrlPort()}>
          <WebMcpFilterTools />
        </FiltersProvider>,
      ),
    );
  });
});
