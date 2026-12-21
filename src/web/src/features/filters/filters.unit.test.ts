import { describe, expect, it, vi } from "vitest";
import { clausePoint } from "../crossfilter/clause";
import { Coordinator } from "../crossfilter/coordinator";
import {
  dimensionGridClauses,
  type DimensionGridValue,
} from "../widgets/inputs/dimension-grid-model";
import { FakeFilterUrlPort } from "./fake-url-port";
import type { Filter, FilterOptions } from "./filter";
import { Filters } from "./filters";

/** The grid's own factory — the wiring its component passes. */
const GRID_OPTIONS: FilterOptions<DimensionGridValue> = {
  column: false,
  clauses: dimensionGridClauses,
};

const ARRAY_CODEC: FilterOptions<string | string[]> = {
  serialize: (value) => {
    if (value === undefined || value === "") return undefined;
    return Array.isArray(value) ? JSON.stringify(value) : value;
  },
  deserialize: (raw) => (raw.startsWith("[") ? JSON.parse(raw) : raw),
};

/** The bound predicate of the filter's published clause — `undefined` when it holds none. */
function publishedPredicate<V>(filter: Filter<V>) {
  return filter.selection.clauses.find((clause) => clause.source === filter)
    ?.predicate;
}

describe("Filters.ensure", () => {
  it("creates a filter whose predicate column defaults to the id", () => {
    const filters = new Filters(new FakeFilterUrlPort(""));
    const filter = filters.ensure("region");
    filter.value = "West";
    expect(publishedPredicate(filter)).toEqual({
      sql: `"region" = ?`,
      params: ["West"],
    });
  });

  it("honours an explicit column over the id", () => {
    const filters = new Filters(new FakeFilterUrlPort(""));
    const filter = filters.ensure("channel_filter", {
      column: "sales_channel",
    });
    filter.value = "Web";
    expect(publishedPredicate(filter)).toEqual({
      sql: `"sales_channel" = ?`,
      params: ["Web"],
    });
  });

  it("defers to an existing filter — a second ensure never resets it", () => {
    const filters = new Filters(new FakeFilterUrlPort("?region=West"));
    const first = filters.ensure("region");
    const second = filters.ensure("region", { initialValue: "East" });
    expect(second).toBe(first);
    expect(second.value).toBe("West");
  });

  it("applies an input's options to a filter a consumer created first", () => {
    const port = new FakeFilterUrlPort('?channel=["a","b"]');
    const filters = new Filters(port);
    // Widget-first order: the consumer's bare ensure holds a mis-decoded
    // string until the input's codec arrives.
    const bare = filters.ensure("channel");
    const configured = filters.ensure("channel", {
      column: "sales_channel",
      ...ARRAY_CODEC,
    });
    expect(configured).toBe(bare);
    expect(configured.value).toEqual(["a", "b"]);
    expect(publishedPredicate(configured)).toEqual({
      sql: `"sales_channel" IN (?, ?)`,
      params: ["a", "b"],
    });
    expect(port.written).toHaveLength(0);
  });

  it("keeps an input's options when a consumer's bare ensure lands second", () => {
    const filters = new Filters(new FakeFilterUrlPort(""));
    filters.ensure<string | string[]>("channel", {
      column: "sales_channel",
      ...ARRAY_CODEC,
    });
    const second = filters.ensure("channel");
    second.value = ["a", "b"];
    expect(publishedPredicate(second)).toEqual({
      sql: `"sales_channel" IN (?, ?)`,
      params: ["a", "b"],
    });
  });

  it("seeds initialValue via setDefault when the existing value is unset", () => {
    const port = new FakeFilterUrlPort("");
    const filters = new Filters(port);
    filters.ensure("region");
    filters.ensure("region", { initialValue: "West" });
    expect(filters.get("region")?.value).toBe("West");
    expect(port.written).toHaveLength(0);
  });

  it("skips initialValue when the existing filter already holds a value", () => {
    const filters = new Filters(new FakeFilterUrlPort("?region=West"));
    filters.ensure("region");
    filters.ensure("region", { initialValue: "East" });
    expect(filters.get("region")?.value).toBe("West");
  });

  it("restores the value from the URL param at creation", () => {
    const filters = new Filters(new FakeFilterUrlPort("?region=West"));
    expect(filters.ensure("region").value).toBe("West");
  });

  it("honours `column: false` over the id default — the filter never predicates", () => {
    const filters = new Filters(new FakeFilterUrlPort(""));
    const filter = filters.ensure("q", { column: false });
    filter.value = "north";
    expect(publishedPredicate(filter)).toBeUndefined();
  });

  it("keeps `column: false` when a consumer's bare ensure lands second", () => {
    const filters = new Filters(new FakeFilterUrlPort(""));
    filters.ensure("q", { column: false });
    const filter = filters.ensure("q");
    filter.value = "north";
    expect(publishedPredicate(filter)).toBeUndefined();
  });
});

describe("Filters selections and coordinator", () => {
  it("hands out the filter's own cross-filter selection per id", () => {
    const filters = new Filters(new FakeFilterUrlPort(""));
    const filter = filters.ensure("region");
    expect(filters.selection("region")).toBe(filter.selection);
  });

  it("selection(id) ensure-creates like ensure — a declared id resolves even without an input", () => {
    const filters = new Filters(new FakeFilterUrlPort("?region=West"));
    const selection = filters.selection("region");
    expect(selection.clauses[0]?.predicate).toEqual({
      sql: `"region" = ?`,
      params: ["West"],
    });
  });

  it("exposes one coordinator for the page", () => {
    const filters = new Filters(new FakeFilterUrlPort(""));
    expect(filters.coordinator).toBeInstanceOf(Coordinator);
  });
});

describe("Filters.list", () => {
  it("returns every held filter in insertion order", () => {
    const filters = new Filters(new FakeFilterUrlPort(""));
    const region = filters.ensure("region");
    const year = filters.ensure("year");

    expect(filters.list()).toEqual([region, year]);
  });

  it("returns the scope's shadows and the page's own filters once each", () => {
    const filters = new Filters(new FakeFilterUrlPort(""));
    filters.ensure("region");
    filters.ensure("year");
    const scope = filters.scoped({
      region: { column: "region", initialValue: "North" },
      island: { column: "island", initialValue: "Dream" },
    });

    const listed = scope.list();

    expect(listed.map((filter) => filter.id)).toEqual([
      "region",
      "year",
      "island",
    ]);
    expect(listed[0]).toBe(scope.get("region"));
    expect(listed[1]).toBe(filters.get("year"));
    expect(listed[2]).toBe(scope.get("island"));
  });
});

describe("Filters lookup", () => {
  it("get returns the filter and has reports membership", () => {
    const filters = new Filters(new FakeFilterUrlPort(""));
    filters.ensure("region");
    expect(filters.get("region")).toBeDefined();
    expect(filters.has("region")).toBe(true);
    expect(filters.get("missing")).toBeUndefined();
    expect(filters.has("missing")).toBe(false);
  });
});

describe("Filters.remove", () => {
  it("clears the value — deleting the URL param — then drops the filter", () => {
    const port = new FakeFilterUrlPort("?region=West");
    const filters = new Filters(port);
    filters.ensure("region");
    filters.remove("region");
    expect(port.written[0]!.searchParams.get("region")).toBeNull();
    expect(filters.has("region")).toBe(false);
  });

  it("is a no-op for an unknown id", () => {
    const port = new FakeFilterUrlPort("");
    const filters = new Filters(port);
    filters.remove("missing");
    expect(port.written).toHaveLength(0);
  });
});

describe("Filters.heldParams", () => {
  it("binds an initialValue the URL does not hold, in its URL-param form", () => {
    const filters = new Filters(new FakeFilterUrlPort(""));
    filters.ensure("females_only", {
      column: false,
      deserialize: (raw) => raw === "true",
      initialValue: true,
    });
    filters.ensure("span", { column: false, initialValue: "last 7 days" });
    expect(filters.heldParams()).toEqual({
      females_only: true,
      span: "last 7 days",
    });
  });

  it("binds a setDefault seed and a list value as the URL would", () => {
    const filters = new Filters(new FakeFilterUrlPort(""));
    filters.ensure("region").setDefault("West");
    filters.ensure("channels", ARRAY_CODEC).setDefault(["web", "store"]);
    expect(filters.heldParams()).toEqual({
      region: "West",
      channels: ["web", "store"],
    });
  });

  it("leaves out a filter whose value is cleared", () => {
    const filters = new Filters(new FakeFilterUrlPort(""));
    filters.ensure("q").value = "";
    filters.ensure("region");
    expect(filters.heldParams()).toEqual({});
  });
});

describe("Filters.subscribe", () => {
  it("fires for a value change on a filter created after subscribing", () => {
    const filters = new Filters(new FakeFilterUrlPort(""));
    let calls = 0;
    filters.subscribe(() => calls++);
    filters.ensure("region").value = "West";
    expect(calls).toBeGreaterThan(0);
  });

  it("stops firing once unsubscribed", () => {
    const filters = new Filters(new FakeFilterUrlPort(""));
    let calls = 0;
    const unsubscribe = filters.subscribe(() => calls++);
    unsubscribe();
    filters.ensure("region").value = "West";
    expect(calls).toBe(0);
  });
});

describe("Filters.syncFromUrl", () => {
  it("re-reads every filter from the URL", () => {
    const port = new FakeFilterUrlPort("");
    const filters = new Filters(port);
    filters.ensure("island");
    filters.ensure("year");
    port.write(new URL("http://biac.test/?island=Dream&year=2008"));

    filters.syncFromUrl();

    expect(filters.get("island")?.value).toBe("Dream");
    expect(filters.get("year")?.value).toBe("2008");
  });
});

describe("Filters.resetAll", () => {
  it("clears every held value, the URL and every chart clause", () => {
    const port = new FakeFilterUrlPort("?region=West&island=Dream");
    const filters = new Filters(port);
    filters.ensure("region");
    filters.ensure("island");
    const chartSource = { reset: vi.fn() };
    filters.selection("amount").update(
      clausePoint("amount", 42, {
        source: chartSource,
        clients: new Set(),
      }),
    );
    const listener = vi.fn();
    filters.subscribe(listener);

    filters.resetAll();

    expect(filters.get("region")?.value).toBeUndefined();
    expect(filters.get("island")?.value).toBeUndefined();
    expect(port.read()?.searchParams.toString()).toBe("");
    expect(filters.selection("amount").clauses).toEqual([]);
    expect(chartSource.reset).toHaveBeenCalledOnce();
    expect(listener).toHaveBeenCalled();
  });
});

describe("Filters.chartSelections", () => {
  it("names the chart-sourced clause in its reader-facing form", () => {
    const filters = new Filters(new FakeFilterUrlPort(""));
    filters
      .selection("region")
      .update(
        clausePoint("region", "West", { source: {}, clients: new Set() }),
      );

    expect(filters.chartSelections.map((entry) => entry.text)).toEqual([
      "region = West",
    ]);
  });

  it("leaves out the filter's own value clause", () => {
    const filters = new Filters(new FakeFilterUrlPort("?region=West"));
    filters.ensure("region");

    expect(filters.chartSelections).toEqual([]);
  });

  it("leaves out every clause a filter mints for its own keys", () => {
    const filters = new Filters(new FakeFilterUrlPort(""));
    const filter = filters.ensure<DimensionGridValue>("grid", GRID_OPTIONS);

    filter.value = { region: ["West"], channel: ["Direct"] };

    expect(filter.selection.clauses).toHaveLength(2);
    expect(filters.chartSelections).toEqual([]);
  });

  it("still names a chart clause published into a multi-clause filter's selection", () => {
    const filters = new Filters(new FakeFilterUrlPort(""));
    const filter = filters.ensure<DimensionGridValue>("grid", GRID_OPTIONS);
    filter.value = { region: ["West"] };
    filter.selection.update(clausePoint("segment", "SMB", { source: {} }));

    expect(filters.chartSelections.map((entry) => entry.text)).toEqual([
      "segment = SMB",
    ]);

    filters.chartSelections[0]?.clear();

    expect(filter.selection.clauses.map((clause) => clause.fields[0])).toEqual([
      "region",
    ]);
  });

  it("clears one chart clause without touching its filter's value", () => {
    const filters = new Filters(new FakeFilterUrlPort("?region=West"));
    filters.ensure("region");
    filters
      .selection("region")
      .update(
        clausePoint("region", "North", { source: {}, clients: new Set() }),
      );

    filters.chartSelections[0]!.clear();

    expect(filters.selection("region").clauses.map((c) => c.value)).toEqual([
      "West",
    ]);
    expect(filters.get("region")?.value).toBe("West");
    expect(filters.chartSelections).toEqual([]);
  });

  it("notifies subscribers when a chart clause arrives and when it clears", () => {
    const filters = new Filters(new FakeFilterUrlPort(""));
    const listener = vi.fn();
    filters.subscribe(listener);
    const selection = filters.selection("region");

    selection.update(
      clausePoint("region", "West", { source: {}, clients: new Set() }),
    );
    const callsAfterPublish = listener.mock.calls.length;
    filters.chartSelections[0]!.clear();

    expect(callsAfterPublish).toBeGreaterThan(0);
    expect(listener.mock.calls.length).toBeGreaterThan(callsAfterPublish);
    expect(filters.chartSelections).toEqual([]);
  });
});

describe("Filters.scoped", () => {
  it("holds the seeded value over the page's URL value", () => {
    const filters = new Filters(new FakeFilterUrlPort("?region=West"));
    const scope = filters.scoped({
      region: { column: "region", initialValue: "North" },
    });

    expect(scope.ensure("region").value).toBe("North");
    expect(filters.ensure("region").value).toBe("West");
  });

  it("publishes the seed as the scope's own clause on its own column", () => {
    const filters = new Filters(new FakeFilterUrlPort(""));
    const scope = filters.scoped({
      by_region: { column: "region", initialValue: "North" },
    });

    expect(publishedPredicate(scope.ensure("by_region"))).toEqual({
      sql: `"region" = ?`,
      params: ["North"],
    });
  });

  it("resolves an unseeded id to the page's own filter object", () => {
    const filters = new Filters(new FakeFilterUrlPort(""));
    const page = filters.ensure("q");
    const scope = filters.scoped({
      region: { column: "region", initialValue: "North" },
    });

    expect(scope.ensure("q")).toBe(page);
    expect(scope.get("q")).toBe(page);
    expect(scope.has("q")).toBe(true);
  });

  it("resolves an unseeded id to the page's own selection object", () => {
    const filters = new Filters(new FakeFilterUrlPort(""));
    const scope = filters.scoped({});

    expect(scope.selection("q")).toBe(filters.selection("q"));
  });

  it("reports an id no level holds as absent", () => {
    const filters = new Filters(new FakeFilterUrlPort(""));
    const scope = filters.scoped({
      region: { column: "region", initialValue: "North" },
    });

    expect(scope.has("nope")).toBe(false);
    expect(scope.get("nope")).toBeUndefined();
  });

  it("fires a scope subscriber for a page change", () => {
    const filters = new Filters(new FakeFilterUrlPort(""));
    const scope = filters.scoped({});
    const listener = vi.fn();
    scope.subscribe(listener);

    filters.ensure("q").value = "zzz";

    expect(listener).toHaveBeenCalled();
  });

  it("stops firing a scope subscriber once unsubscribed", () => {
    const filters = new Filters(new FakeFilterUrlPort(""));
    const scope = filters.scoped({});
    const listener = vi.fn();
    const unsubscribe = scope.subscribe(listener);
    unsubscribe();

    filters.ensure("q").value = "zzz";

    expect(listener).not.toHaveBeenCalled();
  });

  it("forwards resetAll to the page and keeps the seed", () => {
    const filters = new Filters(new FakeFilterUrlPort("?q=zzz"));
    filters.ensure("q");
    const scope = filters.scoped({
      region: { column: "region", initialValue: "North" },
    });

    scope.resetAll();

    expect(filters.ensure("q").value).toBeUndefined();
    expect(scope.ensure("region").value).toBe("North");
  });

  it("binds the page's held params plus the seed", () => {
    const filters = new Filters(new FakeFilterUrlPort("?q=zzz"));
    filters.ensure("q");
    const scope = filters.scoped({
      region: { column: "region", initialValue: "North" },
    });

    expect(scope.heldParams()).toEqual({ q: "zzz", region: "North" });
  });

  it("omits a page param its seed leaves unheld", () => {
    const filters = new Filters(new FakeFilterUrlPort("?q=zzz"));
    filters.ensure("q");
    const scope = filters.scoped({
      region: { column: "region", initialValue: undefined },
    });

    expect(scope.heldParams()).toEqual({ q: "zzz" });
  });

  it("never writes the URL — neither the seed nor a later set", () => {
    const port = new FakeFilterUrlPort("?q=zzz");
    const scope = new Filters(port).scoped({
      region: { column: "region", initialValue: "North" },
    });

    scope.ensure("region").value = "South";

    expect(port.written).toEqual([]);
  });

  it("shares the page's coordinator", () => {
    const filters = new Filters(new FakeFilterUrlPort(""));

    expect(filters.scoped({}).coordinator).toBe(filters.coordinator);
  });

  it("names the page's chart selections, not the scope's own", () => {
    const filters = new Filters(new FakeFilterUrlPort(""));
    const scope = filters.scoped({});

    expect(scope.chartSelections).toBe(filters.chartSelections);
  });

  it("removes an unseeded id on the page", () => {
    const filters = new Filters(new FakeFilterUrlPort("?q=zzz"));
    const scope = filters.scoped({});

    scope.remove("q");

    expect(filters.has("q")).toBe(false);
  });

  it("drops only the shadow when the shadowed id is removed", () => {
    const filters = new Filters(new FakeFilterUrlPort("?region=West"));
    const scope = filters.scoped({
      region: { column: "region", initialValue: "North" },
    });

    scope.remove("region");

    expect(scope.has("region")).toBe(false);
    expect(filters.ensure("region").value).toBe("West");
  });
});
