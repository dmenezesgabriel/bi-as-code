import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { FakeDuckDb } from "../../data/fake-duckdb";
import { renderWithRegistry } from "../value/registry-harness";
import { Conditional } from "./conditional";
import { Else } from "./else-branches";
import { If } from "./if";
import { countingDb, ORDERS } from "./logic.fixture";

/** Mounts one `<If>` inside its `<Conditional>` as a page compiles it. */
function mountIf(props: {
  data?: string;
  filter?: string;
  filters?: string[];
  condition?: string;
  db?: FakeDuckDb;
  url?: string;
}) {
  const { filter, filters, condition, db, url } = props;
  // A filter branch names no fence: `data` defaults only for the count source.
  const data = filter === undefined ? (props.data ?? "orders") : props.data;
  return renderWithRegistry(
    <Conditional>
      <If
        data={data}
        filter={filter}
        filters={filters as never}
        condition={condition as never}
      >
        <p>matched</p>
      </If>
      <Else>
        <p>unmatched</p>
      </Else>
    </Conditional>,
    { db: db ?? countingDb(0), blocks: [ORDERS], url },
  );
}

describe("If", () => {
  it("renders its content for condition=has_rows when the count found rows", async () => {
    mountIf({ filters: ["region"], db: countingDb(2), url: "?region=West" });

    expect(await screen.findByText("matched")).toBeVisible();
  });

  it("renders nothing for condition=has_rows when the count found no rows", async () => {
    mountIf({
      filters: ["region"],
      db: countingDb(0),
      url: "?region=Atlantis",
    });

    expect(await screen.findByText("unmatched")).toBeVisible();
    expect(screen.queryByText("matched")).toBeNull();
  });

  it("renders its content for condition=no_rows when the count found no rows", async () => {
    mountIf({
      condition: "no_rows",
      filters: ["region"],
      db: countingDb(0),
      url: "?region=Atlantis",
    });

    expect(await screen.findByText("matched")).toBeVisible();
  });

  it("renders nothing for condition=no_rows when the count found rows", async () => {
    mountIf({
      condition: "no_rows",
      filters: ["region"],
      db: countingDb(2),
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
    mountIf({ data: "nope", db: countingDb(0) });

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

describe("If filter", () => {
  /** A branch reading `channel` instead of counting a fence. */
  const filterBranch = (condition: string, url: string) =>
    mountIf({ filter: "channel", data: undefined, condition, url });

  it("renders its content for condition=has_value when the filter holds a pick", () => {
    filterBranch("has_value", "?channel=Direct");

    expect(screen.getByText("matched")).toBeVisible();
  });

  it("renders nothing for condition=has_value when the filter holds nothing", () => {
    filterBranch("has_value", "?region=West");

    expect(screen.getByText("unmatched")).toBeVisible();
    expect(screen.queryByText("matched")).toBeNull();
  });

  it("renders its content for condition=no_value when the filter holds nothing", () => {
    filterBranch("no_value", "?region=West");

    expect(screen.getByText("matched")).toBeVisible();
  });

  it("renders nothing for condition=no_value when the filter holds a pick", () => {
    filterBranch("no_value", "?channel=Direct");

    expect(screen.getByText("unmatched")).toBeVisible();
    expect(screen.queryByText("matched")).toBeNull();
  });

  it("reports a row condition on a filter branch as the wrong pair", () => {
    filterBranch("has_rows", "?channel=Direct");

    expect(screen.getByRole("alert")).toHaveTextContent(
      'condition="has_rows" on a filter is not one of has_value, no_value',
    );
  });

  it("reports both sources as a misuse", () => {
    mountIf({ filter: "channel", data: "orders", url: "?channel=Direct" });

    expect(screen.getByRole("alert")).toHaveTextContent(
      "<If> takes either a data prop or a filter prop, not both",
    );
  });

  it("names the filter source when neither source is given", () => {
    renderWithRegistry(
      <Conditional>
        <If data={undefined} condition="has_value">
          child
        </If>
      </Conditional>,
      { blocks: [] },
    );

    expect(screen.getByRole("alert")).toHaveTextContent(
      "<If> requires a data prop naming a query, or a filter prop naming a filter",
    );
  });
});
