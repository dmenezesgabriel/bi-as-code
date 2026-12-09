import { describe, expect, it, vi } from "vitest";
import { FakeFilterUrlPort } from "./fake-url-port";
import { FilterRoster } from "./filter-roster";
import { Filters } from "./filters";

function pageFilters(search = ""): Filters {
  return new Filters(new FakeFilterUrlPort(search));
}

describe("FilterRoster", () => {
  describe("getSnapshot", () => {
    it("is empty with no members", () => {
      const roster = new FilterRoster();

      expect(roster.getSnapshot()).toEqual({ activeCount: 0, chips: [] });
    });

    it("counts only the members that are applied", () => {
      const filters = pageFilters("?region=West");
      const roster = new FilterRoster();

      roster.enlist(filters.ensure("region"));
      roster.enlist(filters.ensure("channel"));

      expect(roster.getSnapshot().activeCount).toBe(1);
    });

    it("counts a filter enlisted twice once", () => {
      const filters = pageFilters("?region=West");
      const roster = new FilterRoster();

      roster.enlist(filters.ensure("region"));
      roster.enlist(filters.ensure("region"));

      expect(roster.getSnapshot().activeCount).toBe(1);
    });

    it("keeps a twice-enlisted filter until its last enlistment ends", () => {
      const filters = pageFilters("?region=West");
      const roster = new FilterRoster();
      const leaveFirst = roster.enlist(filters.ensure("region"));
      const leaveSecond = roster.enlist(filters.ensure("region"));

      leaveFirst();
      const countAfterFirst = roster.getSnapshot().activeCount;
      leaveSecond();

      expect(countAfterFirst).toBe(1);
      expect(roster.getSnapshot()).toEqual({ activeCount: 0, chips: [] });
    });

    it("keeps its snapshot identity until a member changes", () => {
      const filters = pageFilters("?region=West");
      const roster = new FilterRoster();
      roster.enlist(filters.ensure("region"));

      const first = roster.getSnapshot();
      const second = roster.getSnapshot();

      expect(second).toBe(first);
    });
  });

  describe("chips", () => {
    it("names an applied member by its title and formatted value", () => {
      const filters = pageFilters("?region=West");
      const roster = new FilterRoster();

      roster.enlist(filters.ensure("region"), { title: "Region" });

      expect(roster.getSnapshot().chips).toEqual([
        {
          id: "region",
          title: "Region",
          display: "West",
          clear: expect.any(Function),
        },
      ]);
    });

    it("falls back to the filter id and the default display", () => {
      const filters = pageFilters("?region=West");
      const roster = new FilterRoster();
      roster.enlist(filters.ensure("region"));

      expect(
        roster.getSnapshot().chips.map((chip) => [chip.title, chip.display]),
      ).toEqual([["region", "West"]]);
    });

    it("uses the input's own formatter when it supplies one", () => {
      const filters = pageFilters("?region=West");
      const roster = new FilterRoster();

      roster.enlist(filters.ensure("region"), {
        title: "Region",
        format: (value) => `<${String(value)}>`,
      });

      expect(roster.getSnapshot().chips[0]?.display).toBe("<West>");
    });

    it("clears the member's value and drops its chip", () => {
      const filters = pageFilters("?region=West");
      const roster = new FilterRoster();
      roster.enlist(filters.ensure("region"), { title: "Region" });

      roster.getSnapshot().chips[0]?.clear();

      expect(filters.ensure("region").value).toBeUndefined();
      expect(roster.getSnapshot().chips).toEqual([]);
    });

    it("keeps the last title when a shared filter is enlisted twice", () => {
      const filters = pageFilters("?region=West");
      const roster = new FilterRoster();
      const region = filters.ensure("region");

      roster.enlist(region, { title: "Region" });
      roster.enlist(region, { title: "Sales region" });

      expect(roster.getSnapshot().chips[0]?.title).toBe("Sales region");
    });
  });

  describe("subscribe", () => {
    it("notifies when a member enlists and when it leaves", () => {
      const filters = pageFilters("?region=West");
      const roster = new FilterRoster();
      const listener = vi.fn();
      roster.subscribe(listener);

      const leave = roster.enlist(filters.ensure("region"));
      leave();

      expect(listener).toHaveBeenCalledTimes(2);
    });

    it("notifies when a member's value changes", () => {
      const filters = pageFilters();
      const region = filters.ensure<string>("region");
      const roster = new FilterRoster();
      roster.enlist(region);
      const listener = vi.fn();
      roster.subscribe(listener);

      region.value = "West";

      expect(listener).toHaveBeenCalledTimes(1);
      expect(roster.getSnapshot().activeCount).toBe(1);
    });

    it("stops following a member that left", () => {
      const filters = pageFilters();
      const region = filters.ensure<string>("region");
      const roster = new FilterRoster();
      const leave = roster.enlist(region);
      leave();
      const listener = vi.fn();
      roster.subscribe(listener);

      region.value = "West";

      expect(listener).not.toHaveBeenCalled();
      expect(roster.getSnapshot().activeCount).toBe(0);
    });

    it("stops notifying a listener that unsubscribed", () => {
      const filters = pageFilters();
      const roster = new FilterRoster();
      const listener = vi.fn();
      const unsubscribe = roster.subscribe(listener);

      unsubscribe();
      roster.enlist(filters.ensure("region"));

      expect(listener).not.toHaveBeenCalled();
    });
  });
});
