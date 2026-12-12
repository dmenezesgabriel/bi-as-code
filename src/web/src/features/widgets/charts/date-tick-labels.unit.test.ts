import { describe, expect, it } from "vitest";
import {
  isMonthLabel,
  monthChangeTicks,
  timeTickLabels,
} from "./date-tick-labels";

/** The UTC date `day` days after 2026-01-01. */
function day(offset: number, month = 0): Date {
  return new Date(Date.UTC(2026, month, 1 + offset));
}

describe("timeTickLabels", () => {
  it("names the month on the first tick and the bare day after it", () => {
    const days = [day(0), day(1), day(2)];
    const label = timeTickLabels(days);

    expect(days.map((d) => label(d.getTime()))).toEqual(["Jan 1", "2", "3"]);
  });

  it("names the month again where the month changes", () => {
    const days = [day(30), day(31), day(1, 1)];
    const label = timeTickLabels(days);

    expect(days.map((d) => label(d.getTime()))).toEqual([
      "Jan 31",
      "Feb 1",
      "2",
    ]);
  });

  it("keeps one year's dates free of a year", () => {
    const label = timeTickLabels([day(0), day(20, 11)]);

    expect(label(day(0).getTime())).toBe("Jan 1");
  });

  it("adds the year to the first tick of each year a domain crosses", () => {
    const days = [
      new Date(Date.UTC(2025, 11, 30)),
      new Date(Date.UTC(2026, 0, 2)),
    ];
    const label = timeTickLabels(days);

    expect(days.map((d) => label(d.getTime()))).toEqual([
      "Dec 30, 2025",
      "Jan 2, 2026",
    ]);
  });

  it("takes the query's order, not the array's", () => {
    const label = timeTickLabels([day(2), day(0), day(1)]);

    expect(label(day(1).getTime())).toBe("2");
  });

  it("skips cells that are not dates", () => {
    const label = timeTickLabels([null, day(1), day(0), "2026-01-09"]);

    expect(label(day(1).getTime())).toBe("2");
  });

  it("reads a tick the domain does not hold against the date before it", () => {
    const label = timeTickLabels([day(0), day(8)]);

    expect(label(Date.UTC(2026, 0, 3, 6))).toBe("3");
  });
});

describe("isMonthLabel", () => {
  it("tells a month-named label from a bare day", () => {
    expect(isMonthLabel("Jan 5")).toBe(true);
    expect(isMonthLabel("Jan 5, 2026")).toBe(true);
    expect(isMonthLabel("5")).toBe(false);
  });
});

describe("monthChangeTicks", () => {
  it("lists the first tick of each month after the first tick", () => {
    const days = [day(30), day(31), day(0, 1), day(1, 1), day(0, 2)];

    expect(monthChangeTicks(days.map((d) => d.getTime()))).toEqual([
      day(0, 1).getTime(),
      day(0, 2).getTime(),
    ]);
  });

  it("lists nothing when every tick sits in one month", () => {
    expect(monthChangeTicks([day(0).getTime(), day(9).getTime()])).toEqual([]);
  });
});
