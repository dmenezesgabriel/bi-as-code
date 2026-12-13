import { screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { FakeDuckDb } from "../../data/fake-duckdb";
import type { Row } from "../../data/types";
import type { SqlBlock } from "../../pages/types";
import { renderWithRegistry } from "../value/registry-harness";
import { Callout } from "../markdown/callout";
import { Conditional } from "./conditional";
import { Else } from "./else-branches";
import { ElseIf, If } from "./if";

const ORDERS: SqlBlock = { name: "orders", sql: "select * from orders" };
const KPI: SqlBlock = { name: "kpi", sql: "select * from kpi" };
const ALL_ORDERS: Row[] = [{ region: "West" }, { region: "North" }];

/** A fake answering every row-count query with `count` rows. */
function countingFake(count: number): FakeDuckDb {
  return FakeDuckDb.withRowsWhen(ALL_ORDERS, (sql) =>
    sql.includes("match_count") ? [{ match_count: count }] : null,
  );
}

describe("Conditional", () => {
  it("renders the branch whose count matched and nothing else", async () => {
    renderWithRegistry(
      <Conditional>
        <If data="orders" filters={["region"]}>
          <p>rows</p>
        </If>
        <Else>
          <p>none</p>
        </Else>
      </Conditional>,
      { db: countingFake(1), blocks: [ORDERS], url: "?region=West" },
    );

    expect(await screen.findByText("rows")).toBeVisible();
    expect(screen.queryByText("none")).toBeNull();
  });

  it("renders <Else> when the count found no rows", async () => {
    renderWithRegistry(
      <Conditional>
        <If data="orders" filters={["region"]}>
          <p>rows</p>
        </If>
        <Else>
          <p>none</p>
        </Else>
      </Conditional>,
      { db: countingFake(0), blocks: [ORDERS], url: "?region=Atlantis" },
    );

    expect(await screen.findByText("none")).toBeVisible();
    expect(screen.queryByText("rows")).toBeNull();
  });

  it("moves past an unmatched <If> to the <ElseIf> whose count found rows", async () => {
    const fake = FakeDuckDb.withRowsWhen(ALL_ORDERS, (sql) => {
      if (!sql.includes("match_count")) return null;
      return sql.includes("from (select * from kpi)")
        ? [{ match_count: 3 }]
        : [{ match_count: 0 }];
    });

    renderWithRegistry(
      <Conditional>
        <If data="orders" filters={["region"]}>
          <p>orders rows</p>
        </If>
        <ElseIf data="kpi" filters={["region"]}>
          <p>kpi rows</p>
        </ElseIf>
        <Else>
          <p>none</p>
        </Else>
      </Conditional>,
      { db: fake, blocks: [ORDERS, KPI], url: "?region=West" },
    );

    expect(await screen.findByText("kpi rows")).toBeVisible();
    expect(screen.queryByText("orders rows")).toBeNull();
    expect(screen.queryByText("none")).toBeNull();
  });

  it("renders one alert for a failed branch, naming the branch and the query", async () => {
    renderWithRegistry(
      <Conditional>
        <If data="orders">
          <p>rows</p>
        </If>
      </Conditional>,
      {
        db: FakeDuckDb.failing("Catalog Error: Table orders does not exist"),
        blocks: [ORDERS],
      },
    );

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("If");
    expect(alert).toHaveTextContent(
      "Catalog Error: Table orders does not exist",
    );
  });

  it("renders nothing when every branch counted no rows and no <Else> exists", async () => {
    const db = countingFake(0);
    renderWithRegistry(
      <Conditional>
        <If data="orders" filters={["region"]}>
          <p>rows</p>
        </If>
      </Conditional>,
      { db, blocks: [ORDERS], url: "?region=Atlantis" },
    );

    await waitFor(() =>
      expect(
        db.queries.some((query) => query.sql.includes("match_count")),
      ).toBe(true),
    );
    expect(screen.queryByText("rows")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("refuses a <Conditional> with no branches", () => {
    renderWithRegistry(<Conditional />, { blocks: [] });

    expect(screen.getByRole("alert")).toHaveTextContent(
      "requires at least one <If>",
    );
  });

  it("refuses a chain that starts with <Else>", () => {
    renderWithRegistry(
      <Conditional>
        <Else>
          <p>none</p>
        </Else>
      </Conditional>,
      { blocks: [] },
    );

    expect(screen.getByRole("alert")).toHaveTextContent("starts with <If>");
  });

  it("refuses a second <Else>", () => {
    renderWithRegistry(
      <Conditional>
        <If data="orders">a</If>
        <Else>b</Else>
        <Else>c</Else>
      </Conditional>,
      { blocks: [ORDERS] },
    );

    expect(screen.getByRole("alert")).toHaveTextContent(
      "at most one <Else>, and it last",
    );
  });

  it("refuses a child that is not a branch", () => {
    renderWithRegistry(
      <Conditional>
        <If data="orders">a</If>
        <Callout>not a branch</Callout>
      </Conditional>,
      { blocks: [ORDERS] },
    );

    expect(screen.getByRole("alert")).toHaveTextContent(
      "only accepts <If>, <ElseIf> and <Else> children",
    );
  });
});
