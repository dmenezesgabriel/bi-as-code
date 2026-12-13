import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { FakeDuckDb } from "../../data/fake-duckdb";
import type { Row } from "../../data/types";
import { FakeFilterUrlPort } from "../../filters/fake-url-port";
import type { SqlBlock } from "../../pages/types";
import {
  failingData,
  pendingData,
  withPageFilters,
  withQueryData,
} from "../../../../.storybook/decorators";
import { Callout } from "../markdown/callout";
import { expectErrorAlert } from "../state-plays.fixture";
import { Conditional } from "./conditional";
import { Else } from "./else-branches";
import { ElseIf, If } from "./if";
import type { ConditionalProps } from "./types";

const ORDERS: SqlBlock = { name: "orders", sql: "select * from orders" };
const KPI: SqlBlock = { name: "kpi", sql: "select * from kpi" };
const ALL_ROWS: Row[] = [{ region: "West" }, { region: "North" }];

/** A fake whose row counts are `counts` per fence, named by its `from (…)`. */
function countingDb(counts: Readonly<Record<string, number>>): FakeDuckDb {
  return FakeDuckDb.withRowsWhen(ALL_ROWS, (sql) => {
    if (!sql.includes("match_count")) return null;
    const fence = Object.keys(counts).find((name) =>
      sql.includes(`from (select * from ${name})`),
    );
    return fence === undefined ? null : [{ match_count: counts[fence] }];
  });
}

/** Matched when the search narrows the fence to one row. */
const matched = (
  <>
    <If data="orders" filters={["region"]}>
      <Callout type="info" title="Rows match">
        The search found orders in this region.
      </Callout>
    </If>
    <Else>
      <Callout type="warning" title="No rows">
        No region matches your search.
      </Callout>
    </Else>
  </>
);

const meta = {
  title: "Widgets/Conditional",
  component: Conditional,
  args: { children: matched },
} satisfies Meta<ConditionalProps>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The branch whose count found rows wins; `<Else>` never renders. */
export const Matched: Story = {
  decorators: [
    withQueryData([ORDERS], countingDb({ orders: 1 })),
    withPageFilters(new FakeFilterUrlPort("?region=West")),
  ],
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Rows match")).toBeVisible();
    await expect(canvas.queryByText("No rows")).toBeNull();
  },
};

/** A count of zero falls through to `<Else>`. */
export const Unmatched: Story = {
  decorators: [
    withQueryData([ORDERS], countingDb({ orders: 0 })),
    withPageFilters(new FakeFilterUrlPort("?region=Atlantis")),
  ],
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("No rows")).toBeVisible();
    await expect(canvas.queryByText("Rows match")).toBeNull();
  },
};

/** An unmatched `<If>` hands the chain to the `<ElseIf>` whose count found rows. */
export const ElseIfBranch: Story = {
  args: {
    children: (
      <>
        <If data="orders" filters={["region"]}>
          <Callout title="Orders">Orders in the region.</Callout>
        </If>
        <ElseIf data="kpi" filters={["region"]}>
          <Callout title="KPI">Only the KPI has rows.</Callout>
        </ElseIf>
        <Else>
          <Callout type="warning" title="No rows">
            Nothing matched.
          </Callout>
        </Else>
      </>
    ),
  },
  decorators: [
    withQueryData([ORDERS, KPI], countingDb({ orders: 0, kpi: 3 })),
    withPageFilters(new FakeFilterUrlPort("?region=West")),
  ],
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText("Only the KPI has rows."),
    ).toBeVisible();
    await expect(canvas.queryByText("Orders in the region.")).toBeNull();
    await expect(canvas.queryByText("Nothing matched.")).toBeNull();
  },
};

/** Every branch counted zero and no `<Else>` was authored: the chain shows nothing. */
export const NoBranchMatches: Story = {
  args: {
    children: (
      <If data="orders" filters={["region"]}>
        <Callout title="Rows">Rows match.</Callout>
      </If>
    ),
  },
  decorators: [
    withQueryData([ORDERS], countingDb({ orders: 0 })),
    withPageFilters(new FakeFilterUrlPort("?region=Atlantis")),
  ],
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("note")).toBeNull();
    await expect(canvas.queryByRole("alert")).toBeNull();
  },
};

/** Before the first count lands the chain renders nothing — no skeleton invents a height. */
export const Loading: Story = {
  decorators: pendingData([ORDERS]),
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("note")).toBeNull();
    await expect(canvas.queryByRole("alert")).toBeNull();
  },
};

/** A failed count fails the chain: one alert names the branch and the query. */
export const BranchError: Story = {
  decorators: failingData(
    [ORDERS],
    "Catalog Error: Table with name orders does not exist",
  ),
  play: expectErrorAlert("If", "does not exist"),
};

/** A branch beyond the counts — a branch that cannot be nothing — is an
 * author error, never a user state. */
export const NoBranches: Story = {
  args: { children: null },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("alert")).toHaveTextContent(
      "requires at least one <If>",
    );
  },
};

/** A child that is not a branch is reported at the position it sits in. */
export const ChildNotABranch: Story = {
  args: {
    children: (
      <>
        <If data="orders">
          <Callout title="Rows">Rows match.</Callout>
        </If>
        <Callout title="Prose">A callout is not a branch.</Callout>
      </>
    ),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("alert")).toHaveTextContent(
      "only accepts <If>, <ElseIf> and <Else> children",
    );
  },
};
