import { act } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { EChartsType } from "echarts/core";
import type { ChartClickParams } from "./types";
import {
  expectPublishedToOthers,
  IdleQueryClient,
  renderInteractor,
} from "./chart-interactor.fixture";
import { dimRegionData, useRegionSelect } from "./use-region-select";

const CLIENT = new IdleQueryClient();

/** A region click in the shape echarts hands a map series' `click` listener. */
function regionClick(
  name: unknown,
  init?: { shift?: boolean; meta?: boolean },
): ChartClickParams {
  return {
    componentType: "series",
    name: name as string,
    value: 1200,
    event: {
      event: { shiftKey: init?.shift ?? false, metaKey: init?.meta ?? false },
    },
  };
}

function renderRegionSelect(field: string | undefined) {
  return renderInteractor("region", () => useRegionSelect(field, CLIENT));
}

/** A mounted region interactor plus a `click` that plays a region click inside `act`. */
function regionSelectScene(field: string) {
  const { result } = renderRegionSelect(field);
  const { filters, region } = result.current;
  const click = (name: unknown, init?: { shift?: boolean; meta?: boolean }) =>
    act(() => region.click?.(regionClick(name, init)));
  return { filters, click, region };
}

/** A live chart whose applied option holds the given map data. */
function instanceWith(data: unknown[]) {
  const applied: unknown[] = [];
  const instance = {
    getOption: () => ({ series: [{ data }] }),
    setOption: (option: unknown) => applied.push(option),
  } as unknown as EChartsType;
  return { instance, applied };
}

describe("dimRegionData", () => {
  it("dims the regions outside the held names, keeping the held ones bare", () => {
    // Arrange
    const data = [
      { name: "West", value: 1200 },
      { name: "North", value: 800 },
    ];

    // Assert
    expect(dimRegionData(data, ["West"])).toEqual([
      { name: "West", value: 1200 },
      {
        name: "North",
        value: 800,
        itemStyle: { opacity: 0.2 },
        label: { opacity: 0.2 },
      },
    ]);
  });

  it("strips a previous dim once the selection clears", () => {
    // Arrange
    const dimmed = [
      { name: "West", value: 1200 },
      {
        name: "North",
        value: 800,
        itemStyle: { opacity: 0.2 },
        label: { opacity: 0.2 },
      },
    ];

    // Assert
    expect(dimRegionData(dimmed, [])).toEqual([
      { name: "West", value: 1200 },
      { name: "North", value: 800 },
    ]);
  });
});

describe("useRegionSelect", () => {
  it("returns no handler without a bound field", () => {
    // Act
    const { result } = renderRegionSelect(undefined);

    // Assert
    expect(result.current.region.click).toBeUndefined();
  });

  it("publishes the clicked region's name into the id column's selection", () => {
    // Arrange
    const { filters, click } = regionSelectScene("country");

    // Act
    click("West");

    // Assert
    expectPublishedToOthers(filters, {
      field: "country",
      client: CLIENT,
      predicate: { sql: `"country" = ?`, params: ["West"] },
    });
  });

  it("accumulates shift clicks into a list and toggles one back off", () => {
    // Arrange
    const { filters, click } = regionSelectScene("country");

    // Act
    click("West");
    click("North", { shift: true });
    const list = filters.selection("country").clauses[0];

    // Assert
    expect(list?.meta?.type).toBe("list");
    expect(list?.value).toEqual(["West", "North"]);

    // Act
    click("West", { shift: true });

    // Assert
    expect(filters.selection("country").clauses[0]?.meta?.type).toBe("point");
    expect(filters.selection("country").clauses[0]?.value).toBe("North");
  });

  it("clears the clause on a plain click on the lone held region", () => {
    // Arrange
    const { filters, click } = regionSelectScene("country");

    // Act
    click("West");
    click("West");

    // Assert
    expect(filters.selection("country").clauses).toHaveLength(0);
  });

  it("ignores a click on anything but a series mark", () => {
    // Arrange
    const { result } = renderRegionSelect("country");
    const { filters, region } = result.current;

    // Act
    act(() => region.click?.({ componentType: "legend", name: "West" }));

    // Assert
    expect(filters.selection("country").clauses).toHaveLength(0);
  });

  it("dims the regions a held selection leaves out, and undims on reset", () => {
    // Arrange
    const { click, region } = regionSelectScene("country");
    const { instance, applied } = instanceWith([
      { name: "West", value: 1200 },
      { name: "North", value: 800 },
    ]);
    act(() => region.optionApplied(instance));

    // Act
    click("West");

    // Assert
    expect(applied).toEqual([
      {
        series: [
          {
            data: [
              { name: "West", value: 1200 },
              {
                name: "North",
                value: 800,
                itemStyle: { opacity: 0.2 },
                label: { opacity: 0.2 },
              },
            ],
          },
        ],
      },
    ]);
  });

  it("re-dims after a repaint rebuilt the option undimmed", () => {
    // Arrange
    const { click, region } = regionSelectScene("country");
    const { instance, applied } = instanceWith([
      { name: "West", value: 1200 },
      { name: "North", value: 800 },
    ]);
    act(() => region.optionApplied(instance));
    click("West");
    applied.length = 0;

    // Act
    act(() => region.optionApplied(instance));

    // Assert
    expect(applied).toHaveLength(1);
  });
});
