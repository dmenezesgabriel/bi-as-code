import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { ReactNode } from "react";
import { FakeDuckDb } from "../../data/fake-duckdb";
import type { Row } from "../../data/types";
import { renderWithPageFilters } from "../../filters/page-filters.fixture";
import { useFilterValue } from "../../filters/use-filter-value";
import type { SqlBlock } from "../../pages/types";
import { Repeat } from "./repeat";
import type { RepeatProps } from "./types";

const REGION_WEEK: SqlBlock = {
  name: "region_week",
  sql: "select * from region_week",
};

const REGION_ROWS: Row[] = [
  { region: "North", week: 1, revenue: 10 },
  { region: "South", week: 1, revenue: 20 },
  { region: "West", week: 1, revenue: 30 },
];

const VALUE_ROWS: Row[] = [
  { value: "North" },
  { value: "South" },
  { value: "West" },
];

/**
 * The distinct-value query answers the picked value's own row, as duckdb-wasm
 * would once the predicate binds; every other query reads the fence's rows.
 */
function regionsDb(): FakeDuckDb {
  return FakeDuckDb.withRowsWhen(REGION_ROWS, (sql, params) => {
    if (!sql.includes("as value")) return null;
    const picked = params[0];
    return VALUE_ROWS.filter(
      (row) => picked === undefined || row.value === picked,
    );
  });
}

/** The filter a section holds, read the way a child widget reads it. */
function ScopedValueProbe({ id }: { readonly id: string }) {
  const value = useFilterValue(id);
  return <span>{`${id}: ${String(value ?? "unset")}`}</span>;
}

function renderRepeat({
  props = {},
  children,
  db = regionsDb(),
  sqlBlocks = [REGION_WEEK],
  url,
}: {
  props?: Partial<RepeatProps>;
  children?: ReactNode;
  db?: FakeDuckDb;
  sqlBlocks?: readonly SqlBlock[];
  url?: string;
} = {}): { db: FakeDuckDb } {
  return renderWithPageFilters({
    db,
    sqlBlocks,
    url,
    children: (
      <Repeat
        data="region_week"
        column="region"
        id="by_region"
        filters="region"
        title="Region: {value}"
        {...props}
      >
        {children === undefined ? (
          <ScopedValueProbe id="by_region" />
        ) : (
          children
        )}
      </Repeat>
    ),
  });
}

/** A section's label, read through the id it points at — the same name a screen reader gets. */
function labelOf(section: HTMLElement): string {
  const id = section.getAttribute("aria-labelledby") ?? "";
  return document.getElementById(id)?.textContent ?? "";
}

describe("Repeat", () => {
  it("renders one named section per distinct value, every label resolving", async () => {
    renderRepeat();

    const sections = await screen.findAllByRole("region");

    expect(sections.map(labelOf)).toEqual([
      "Region: North",
      "Region: South",
      "Region: West",
    ]);
    expect(
      screen.getByRole("region", { name: "Region: West" }),
    ).toBeInTheDocument();
  });

  it("labels sections without adding a heading the table of contents would list", async () => {
    renderRepeat();

    await screen.findAllByRole("region");

    expect(screen.queryAllByRole("heading")).toHaveLength(0);
  });

  it("labels an untitled repeat with each iteration's own value", async () => {
    renderRepeat({ props: { title: undefined } });

    const sections = await screen.findAllByRole("region");

    expect(sections.map(labelOf)).toEqual(["North", "South", "West"]);
  });

  it("writes a date value in the filter's display form", async () => {
    const day = new Date(2024, 2, 5);
    renderRepeat({
      db: FakeDuckDb.withRowsWhen([{ region: day }], (sql) =>
        sql.includes("as value") ? [{ value: day }] : null,
      ),
    });

    expect(
      await screen.findByRole("region", { name: "Region: 2024-03-05" }),
    ).toBeInTheDocument();
  });

  it("seeds each iteration's filter and falls through to the page for other ids", async () => {
    renderRepeat({
      url: "?channel=Direct",
      children: (
        <>
          <ScopedValueProbe id="by_region" />
          <ScopedValueProbe id="channel" />
        </>
      ),
    });

    const sections = await screen.findAllByRole("region");

    expect(
      within(sections[0]!).getByText("by_region: North"),
    ).toBeInTheDocument();
    expect(
      within(sections[2]!).getByText("by_region: West"),
    ).toBeInTheDocument();
    for (const section of sections) {
      expect(within(section).getByText("channel: Direct")).toBeInTheDocument();
    }
  });

  it("narrows the repeated set to the value the page filter holds", async () => {
    renderRepeat({ url: "?region=West" });

    const sections = await screen.findAllByRole("region");

    expect(sections.map(labelOf)).toEqual(["Region: West"]);
  });

  it("renders nothing when the fence holds no values", async () => {
    const { db } = renderRepeat({ db: FakeDuckDb.withRows([]) });

    await waitFor(() => expect(db.queries).not.toHaveLength(0));
    expect(screen.queryAllByRole("region")).toHaveLength(0);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("reports a failed values query with the query's own message", async () => {
    renderRepeat({ db: FakeDuckDb.failing("no such table: region_week") });

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent('could not read "region" values:');
    expect(alert).toHaveTextContent("no such table: region_week");
  });

  it("tells the author a repeat has nothing to repeat", () => {
    renderRepeat({ children: null });

    expect(screen.getByRole("alert")).toHaveTextContent(
      "has no children to repeat",
    );
  });

  it.each([
    ["data", { data: undefined }, "requires a data prop naming a query"],
    [
      "column",
      { column: undefined },
      "requires a column prop naming the value column",
    ],
    [
      "id",
      { id: undefined },
      "requires an id prop naming the filter each iteration holds",
    ],
  ] as const)(
    "names the %s prop an author left out",
    (_name, props, message) => {
      renderRepeat({ props });

      expect(screen.getByRole("alert")).toHaveTextContent(message);
    },
  );

  it("reports a data name no query in the registry holds", async () => {
    renderRepeat({ sqlBlocks: [] });

    expect(await screen.findByRole("alert")).toHaveTextContent(
      'no query named "region_week"',
    );
  });

  it("renders nothing while the first values read is in flight", () => {
    renderRepeat({ db: FakeDuckDb.pending() });

    expect(screen.queryAllByRole("region")).toHaveLength(0);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
