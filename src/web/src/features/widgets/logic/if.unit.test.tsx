import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { FakeDuckDb } from "../../data/fake-duckdb";
import type { Row } from "../../data/types";
import type { SqlBlock } from "../../pages/types";
import { renderWithRegistry } from "../value/registry-harness";
import { Conditional } from "./conditional";
import { Else } from "./else-branches";
import { If } from "./if";

const ORDERS: SqlBlock = { name: "orders", sql: "select * from orders" };
const ALL_ORDERS: Row[] = [{ region: "West" }, { region: "North" }];

/** A fake answering every row-count query with `count` rows. */
function countingFake(count: number): FakeDuckDb {
  return FakeDuckDb.withRowsWhen(ALL_ORDERS, (sql) =>
    sql.includes("match_count") ? [{ match_count: count }] : null,
  );
}

/** Mounts one `<If>` inside its `<Conditional>` as a page compiles it. */
function mountIf(props: {
  data?: string;
  filters?: string[];
  condition?: "has_rows" | "no_rows" | "nonsense";
  db?: FakeDuckDb;
  url?: string;
}) {
  const { data = "orders", filters, condition, db, url } = props;
  return renderWithRegistry(
    <Conditional>
      <If data={data} filters={filters as never} condition={condition as never}>
        <p>matched</p>
      </If>
      <Else>
        <p>unmatched</p>
      </Else>
    </Conditional>,
    { db: db ?? countingFake(0), blocks: [ORDERS], url },
  );
}

describe("If", () => {
  it("renders its content for condition=has_rows when the count found rows", async () => {
    mountIf({ filters: ["region"], db: countingFake(2), url: "?region=West" });

    expect(await screen.findByText("matched")).toBeVisible();
  });

  it("renders nothing for condition=has_rows when the count found no rows", async () => {
    mountIf({
      filters: ["region"],
      db: countingFake(0),
      url: "?region=Atlantis",
    });

    expect(await screen.findByText("unmatched")).toBeVisible();
    expect(screen.queryByText("matched")).toBeNull();
  });

  it("renders its content for condition=no_rows when the count found no rows", async () => {
    mountIf({
      condition: "no_rows",
      filters: ["region"],
      db: countingFake(0),
      url: "?region=Atlantis",
    });

    expect(await screen.findByText("matched")).toBeVisible();
  });

  it("renders nothing for condition=no_rows when the count found rows", async () => {
    mountIf({
      condition: "no_rows",
      filters: ["region"],
      db: countingFake(2),
      url: "?region=West",
    });

    expect(await screen.findByText("unmatched")).toBeVisible();
    expect(screen.queryByText("matched")).toBeNull();
  });

  it("renders an alert naming both conditions when condition is not one", () => {
    mountIf({ condition: "nonsense" });

    expect(screen.getByRole("alert")).toHaveTextContent(
      'condition="nonsense" is not one of has_rows, no_rows',
    );
  });

  it("renders an alert when the branch names no data", () => {
    renderWithRegistry(
      <Conditional>
        <If condition="has_rows">child</If>
      </Conditional>,
      { blocks: [] },
    );

    expect(screen.getByRole("alert")).toHaveTextContent(
      "<If> requires a data prop",
    );
  });

  it("renders an alert when mounted outside a <Conditional>", () => {
    render(
      <If data="orders" condition="has_rows">
        child
      </If>,
    );

    expect(screen.getByRole("alert")).toHaveTextContent(
      "must be a direct child of <Conditional>",
    );
  });

  it("fails the chain naming the branch when its data names no fence", async () => {
    mountIf({ data: "nope", db: countingFake(0) });

    expect(await screen.findByRole("alert")).toHaveTextContent(
      'no query named "nope"',
    );
  });

  it("renders nothing while the first count is still in flight", () => {
    mountIf({ db: FakeDuckDb.pending() });

    expect(screen.queryByText("matched")).toBeNull();
    expect(screen.queryByText("unmatched")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
