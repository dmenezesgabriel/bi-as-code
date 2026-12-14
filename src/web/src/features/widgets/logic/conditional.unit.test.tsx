import { screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { ReactNode } from "react";
import { FakeDuckDb } from "../../data/fake-duckdb";
import type { SqlBlock } from "../../pages/types";
import { renderWithRegistry } from "../value/registry-harness";
import { Callout } from "../markdown/callout";
import { Conditional } from "./conditional";
import { Else } from "./else-branches";
import { ElseIf, If } from "./if";
import { countingDb, countingDbByFence, KPI, ORDERS } from "./logic.fixture";

/** The authored chain every count story shares: one branch, one fallback.
 * Siblings in an array, the way MDX compiles authored children. */
const CHAIN = [
  <If key="if" data="orders" filters={["region"]}>
    <p>rows</p>
  </If>,
  <Else key="else">
    <p>none</p>
  </Else>,
];

/** Mounts a chain as a compiled page does: a fake runtime and a seeded URL. */
function mountChain(
  children: ReactNode = CHAIN,
  {
    db = countingDb(0),
    url,
    blocks = [ORDERS],
  }: { db?: FakeDuckDb; url?: string; blocks?: SqlBlock[] } = {},
) {
  return renderWithRegistry(<Conditional>{children}</Conditional>, {
    db,
    blocks,
    url,
  });
}

describe("Conditional", () => {
  it("renders the branch whose count matched and nothing else", async () => {
    mountChain(CHAIN, { db: countingDb(1), url: "?region=West" });

    expect(await screen.findByText("rows")).toBeVisible();
    expect(screen.queryByText("none")).toBeNull();
  });

  it("renders <Else> when the count found no rows", async () => {
    mountChain(CHAIN, { db: countingDb(0), url: "?region=Atlantis" });

    expect(await screen.findByText("none")).toBeVisible();
    expect(screen.queryByText("rows")).toBeNull();
  });

  it("moves past an unmatched <If> to the <ElseIf> whose count found rows", async () => {
    mountChain(
      [
        <If key="if" data="orders" filters={["region"]}>
          <p>orders rows</p>
        </If>,
        <ElseIf key="else-if" data="kpi" filters={["region"]}>
          <p>kpi rows</p>
        </ElseIf>,
        <Else key="else">
          <p>none</p>
        </Else>,
      ],
      {
        db: countingDbByFence({ orders: 0, kpi: 3 }),
        url: "?region=West",
        blocks: [ORDERS, KPI],
      },
    );

    expect(await screen.findByText("kpi rows")).toBeVisible();
    expect(screen.queryByText("orders rows")).toBeNull();
    expect(screen.queryByText("none")).toBeNull();
  });

  it("renders one alert for a failed branch, naming the branch and the query", async () => {
    mountChain(
      <If data="orders">
        <p>rows</p>
      </If>,
      {
        db: FakeDuckDb.failing(
          "Catalog Error: Table with name orders does not exist",
        ),
      },
    );

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("If");
    expect(alert).toHaveTextContent(
      "Catalog Error: Table with name orders does not exist",
    );
  });

  it("renders nothing when every branch counted no rows and no <Else> exists", async () => {
    const db = countingDb(0);
    mountChain(
      <If data="orders" filters={["region"]}>
        <p>rows</p>
      </If>,
      { db, url: "?region=Atlantis" },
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
    mountChain(null);

    expect(screen.getByRole("alert")).toHaveTextContent(
      "requires at least one <If>",
    );
  });

  it("refuses a chain that starts with <Else>", () => {
    mountChain(
      <Else>
        <p>none</p>
      </Else>,
    );

    expect(screen.getByRole("alert")).toHaveTextContent("starts with <If>");
  });

  it("refuses a second <Else>", () => {
    mountChain([
      <If key="a" data="orders">
        a
      </If>,
      <Else key="b">b</Else>,
      <Else key="c">c</Else>,
    ]);

    expect(screen.getByRole("alert")).toHaveTextContent(
      "at most one <Else>, and it last",
    );
  });

  it("refuses a child that is not a branch", () => {
    mountChain([
      <If key="if" data="orders">
        a
      </If>,
      <Callout key="callout">not a branch</Callout>,
    ]);

    expect(screen.getByRole("alert")).toHaveTextContent(
      "only accepts <If>, <ElseIf> and <Else> children",
    );
  });
});
