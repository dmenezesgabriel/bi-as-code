import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import {
  withDataRuntime,
  withMemoryRouter,
} from "../../../.storybook/decorators";
import { FakeDuckDb } from "../data/fake-duckdb";
import type { Row } from "../data/types";
import { Callout } from "../widgets/markdown/callout";
import { BigValue } from "../widgets/value/big-value";
import { Sparkline } from "../widgets/value/sparkline-widget";
import { MarkdownPage } from "./markdown-page";
import { compiledPage } from "./page-module.fixture";
import type { SqlBlock } from "./types";

/**
 * The catalog page for project components. A component's tag is expanded
 * while the page compiles — the page module carries the body with the call
 * site's values filled in — so there is no runtime component to mount here:
 * the stories show the page a reader gets, once per call site.
 */
const meta: Meta<typeof MarkdownPage> = {
  title: "Pages/Components",
  component: MarkdownPage,
  args: { siteTitle: "biac" },
};

export default meta;
type Story = StoryObj<typeof MarkdownPage>;

const MONTHLY_REVENUE: SqlBlock = {
  name: "monthly_revenue",
  sql: "select sum(amount) as revenue, count(*) as orders from orders",
};

const TOTALS: Row[] = [{ revenue: 128_400, orders: 355 }];

const weeklySql = (region: string): string =>
  `select week, sum(amount) as revenue from orders where region = '${region}' group by week order by week`;

/** One call site's own copy of the component's fence, as expansion names it. */
const SCOPED_FENCES: SqlBlock[] = [
  { name: "RevenueSpark@1:weekly", sql: weeklySql("West") },
  { name: "RevenueSpark@2:weekly", sql: weeklySql("North") },
];

const WEST: Row[] = [1, 2, 3, 4, 5].map((week) => ({
  week,
  revenue: 900 + week * 60,
}));
const NORTH: Row[] = [1, 2, 3, 4, 5].map((week) => ({
  week,
  revenue: 1400 - week * 90,
}));

/** Two calls of the card, each over the page's own fence. */
export const ExpandedAtCallSite: Story = {
  args: {
    page: compiledPage({
      title: "Reusable components",
      sqlBlocks: [MONTHLY_REVENUE],
      default: () => (
        <>
          <h1>Reusable components</h1>
          <p>
            A page calls{" "}
            <code>
              {
                '<KpiCard title="Revenue, this quarter" data="monthly_revenue" />'
              }
            </code>{" "}
            and the component&apos;s body arrives in its place.
          </p>
          <Callout type="info" title="Expanded while the page compiled">
            Both cards below are call sites of one file, components/KpiCard.md.
            The values each one passed are already in the page module the
            browser loaded.
          </Callout>
          <BigValue
            data="monthly_revenue"
            column="revenue"
            title="Revenue, this quarter"
            fmt="usd"
          />
          <BigValue
            data="monthly_revenue"
            column="orders"
            title="Orders, this quarter"
            fmt="num0"
          />
        </>
      ),
    }),
  },
  decorators: [
    withMemoryRouter(["/reusable-components"], "/reusable-components"),
    withDataRuntime(FakeDuckDb.withRows(TOTALS)),
  ],
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText("Revenue, this quarter"),
    ).toBeVisible();
    await expect(await canvas.findByText("$128k")).toBeVisible();
    await expect(await canvas.findByText("Orders, this quarter")).toBeVisible();
    await expect(await canvas.findByText("355")).toBeVisible();
  },
};

/** Two calls of a component that declares its own fence: one copy each, so
 * neither call site reads the other's rows. */
export const OwnFencePerCallSite: Story = {
  args: {
    page: compiledPage({
      title: "Reusable components",
      sqlBlocks: SCOPED_FENCES,
      default: () => (
        <>
          <h1>Reusable components</h1>
          <Callout type="info" title="One fence, two copies">
            components/RevenueSpark.md declares ` ```sql weekly `. The first
            call&apos;s copy is RevenueSpark@1:weekly and the second&apos;s is
            RevenueSpark@2:weekly, so the two regions never share a query.
          </Callout>
          <p>
            <strong>West</strong> revenue, week by week{" "}
            <Sparkline
              data="RevenueSpark@1:weekly"
              x="week"
              y="revenue"
              label="West revenue, week by week"
            />
          </p>
          <p>
            <strong>North</strong> revenue, week by week{" "}
            <Sparkline
              data="RevenueSpark@2:weekly"
              x="week"
              y="revenue"
              label="North revenue, week by week"
            />
          </p>
        </>
      ),
    }),
  },
  decorators: [
    withMemoryRouter(["/reusable-components"], "/reusable-components"),
    withDataRuntime(
      FakeDuckDb.withRowsWhen(WEST, (sql) =>
        sql.includes("'North'") ? NORTH : null,
      ),
    ),
  ],
  play: async ({ canvas }) => {
    const west = await canvas.findByRole("img", {
      name: "West revenue, week by week",
    });
    const north = await canvas.findByRole("img", {
      name: "North revenue, week by week",
    });
    const drawn = (mark: HTMLElement) =>
      mark.querySelector("path")?.getAttribute("d");
    await expect(drawn(west)).toBeDefined();
    await expect(drawn(west)).not.toBe(drawn(north));
  },
};
