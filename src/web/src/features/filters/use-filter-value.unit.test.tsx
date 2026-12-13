import { act, render } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { FakeFilterUrlPort } from "./fake-url-port";
import type { FilterOptions } from "./filter";
import { FilterRoster } from "./filter-roster";
import { FilterRosterProvider } from "./filter-roster-context";
import { FiltersProvider, usePageFilters } from "./page-filters-context";
import { useFilterValue } from "./use-filter-value";

const LIST_CODEC: FilterOptions<string | string[]> = {
  serialize: (value) => (Array.isArray(value) ? JSON.stringify(value) : value),
  deserialize: (raw) => (raw.startsWith("[") ? JSON.parse(raw) : raw),
};

/**
 * Reads `channel` through the hook, with an input's codec configured beside
 * it the way `usePageFilter` configures one, and hands the test a button
 * that changes the value as a reader's pick would.
 */
function probe(seen: unknown[], opts?: FilterOptions<string | string[]>) {
  return function Probe() {
    const filters = usePageFilters();
    const value = useFilterValue("channel");
    seen.push(value);
    // Ensure-once, as an input does: re-configuring per render would
    // re-decode the URL into a fresh array and notify forever.
    const [filter] = useState(() => filters?.ensure("channel", opts));
    return (
      <button
        type="button"
        onClick={() => {
          filter!.value = ["Direct", "Partner"];
        }}
      >
        pick two
      </button>
    );
  };
}

/** Mounts a probe inside the page's own providers, as a rendered page does. */
function mountProbe(
  seen: unknown[],
  {
    url,
    opts,
    roster,
  }: {
    url?: string;
    opts?: FilterOptions<string | string[]>;
    roster?: FilterRoster;
  } = {},
) {
  const Probe = probe(seen, opts);
  const probeElement = roster ? (
    <FilterRosterProvider roster={roster}>
      <Probe />
    </FilterRosterProvider>
  ) : (
    <Probe />
  );
  return render(
    <FiltersProvider port={new FakeFilterUrlPort(url ?? "")}>
      {probeElement}
    </FiltersProvider>,
  );
}

describe("useFilterValue", () => {
  it("is undefined outside a FiltersProvider", () => {
    const seen: unknown[] = [];
    const Probe = probe(seen);

    render(<Probe />);

    expect(seen[0]).toBeUndefined();
  });

  it("reads the value only the URL holds, on the first render", () => {
    const seen: unknown[] = [];

    mountProbe(seen, { url: "?channel=Direct" });

    expect(seen[0]).toBe("Direct");
  });

  it("reads nothing when no filter holds the id", () => {
    const seen: unknown[] = [];

    mountProbe(seen, { url: "?region=West" });

    expect(seen[0]).toBeUndefined();
  });

  it("re-renders with the value the filter holds after a pick", () => {
    const seen: unknown[] = [];

    const { getByRole } = mountProbe(seen, { opts: LIST_CODEC });
    act(() => getByRole("button").click());

    expect(seen.at(-1)).toEqual(["Direct", "Partner"]);
  });

  it("enlists nothing in the enclosing roster — a reader owns no chip", () => {
    const roster = new FilterRoster();
    const seen: unknown[] = [];

    const { getByRole } = mountProbe(seen, {
      opts: LIST_CODEC,
      roster,
    });
    act(() => getByRole("button").click());

    expect(roster.getSnapshot().chips).toEqual([]);
    expect(roster.getSnapshot().activeCount).toBe(0);
  });

  it("rejects the editor's URL key", () => {
    function Probe() {
      useFilterValue("edit");
      return null;
    }

    expect(() =>
      render(
        <FiltersProvider port={new FakeFilterUrlPort("")}>
          <Probe />
        </FiltersProvider>,
      ),
    ).toThrow('Reserved filter id "edit"');
  });
});
