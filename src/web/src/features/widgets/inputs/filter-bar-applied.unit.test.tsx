import { act, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { clausePoint } from "../../crossfilter/clause";
import { stubIntersectionObserver } from "../../chrome/intersection-observer.stub";
import { FakeFilterUrlPort } from "../../filters/fake-url-port";
import {
  FiltersProvider,
  usePageFilters,
} from "../../filters/page-filters-context";
import { FilterBar } from "./filter-bar";
import { TextInput } from "./text-input";
import { Toggle } from "./toggle";

/** Publishes a chart clause into `region`'s selection, as a chart gesture does. */
function ChartSelectionProbe() {
  const filters = usePageFilters();
  return (
    <button
      type="button"
      onClick={() =>
        filters?.selection("region").update(
          clausePoint("region", "West", {
            source: {},
            clients: new Set(),
          }),
        )
      }
    >
      Select West
    </button>
  );
}

function renderBarWithFilters(
  search: string,
  children: ReactNode = (
    <>
      <TextInput id="region" title="Region" />
      <Toggle id="large_orders" label="Large orders only" />
    </>
  ),
) {
  const io = stubIntersectionObserver();
  render(
    <FiltersProvider port={new FakeFilterUrlPort(search)}>
      <FilterBar>{children}</FilterBar>
    </FiltersProvider>,
  );
  return io;
}

function removeTarget(title: string): HTMLElement {
  return screen.getByRole("button", { name: `Remove ${title} filter` });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("FilterBar applied filters", () => {
  it("names every applied input and clears one without touching the others", () => {
    renderBarWithFilters("?region=West&large_orders=true");

    expect(screen.getByText("Region: West")).toBeInTheDocument();
    expect(screen.getByText("Large orders only: On")).toBeInTheDocument();
    expect(removeTarget("Region")).toHaveClass("size-6");

    fireEvent.click(removeTarget("Region"));

    expect(screen.queryByText("Region: West")).not.toBeInTheDocument();
    expect(screen.getByText("Large orders only: On")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Remove Large orders only filter" }),
    ).toHaveFocus();
  });

  it("clears every value and the URL through one Reset all", () => {
    renderBarWithFilters("?region=West&large_orders=true");
    const region = screen.getByRole("textbox", { name: "Region" });

    fireEvent.click(screen.getByRole("button", { name: "Reset all" }));

    expect(region).toHaveValue("");
    expect(screen.queryByText("Region: West")).not.toBeInTheDocument();
    expect(screen.queryByText("Large orders only: On")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reset all" })).toBeNull();
    expect(region).toHaveFocus();
  });

  it("shows no chip row while nothing is applied", () => {
    renderBarWithFilters("");

    expect(screen.queryByRole("group", { name: "Applied filters" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Reset all" })).toBeNull();
  });

  it("names a chart-sourced clause and clears it in one click", () => {
    renderBarWithFilters("", <ChartSelectionProbe />);
    fireEvent.click(screen.getByRole("button", { name: "Select West" }));

    expect(screen.getByText("Chart · region = West")).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", {
        name: "Clear chart selection region = West",
      }),
    );

    expect(screen.queryByText("Chart · region = West")).not.toBeInTheDocument();
  });

  it("clears a chart clause through the page-level Reset all", () => {
    renderBarWithFilters("?region=West", <ChartSelectionProbe />);
    fireEvent.click(screen.getByRole("button", { name: "Select West" }));

    fireEvent.click(screen.getByRole("button", { name: "Reset all" }));

    expect(screen.queryByText("Chart · region = West")).not.toBeInTheDocument();
    expect(screen.queryByText("Region: West")).not.toBeInTheDocument();
  });

  it("keeps a chart clause and Reset all in reach once the bar docks", () => {
    const io = renderBarWithFilters(
      "?region=West",
      <>
        <TextInput id="region" title="Region" />
        <ChartSelectionProbe />
      </>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Select West" }));

    act(() => io.fire(false));

    expect(screen.getByRole("button", { name: "Filters" })).toBeInTheDocument();
    expect(screen.getByText("Chart · region = West")).toBeVisible();
    expect(screen.getByRole("button", { name: "Reset all" })).toBeVisible();
    // The input chip lives in the panel, which is hidden while collapsed.
    expect(screen.getByText("Region: West")).not.toBeVisible();
  });

  it("hands focus to Reset all when the last chart chip clears beside an input chip", () => {
    renderBarWithFilters(
      "?region=West",
      <>
        <TextInput id="region" title="Region" />
        <ChartSelectionProbe />
      </>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Select West" }));

    fireEvent.click(
      screen.getByRole("button", {
        name: "Clear chart selection region = West",
      }),
    );

    expect(screen.getByRole("button", { name: "Reset all" })).toHaveFocus();
  });
});
