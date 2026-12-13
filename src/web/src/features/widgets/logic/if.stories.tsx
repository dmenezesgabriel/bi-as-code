import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { FakeDuckDb } from "../../data/fake-duckdb";
import type { Row } from "../../data/types";
import { FakeFilterUrlPort } from "../../filters/fake-url-port";
import type { SqlBlock } from "../../pages/types";
import {
  withPageFilters,
  withQueryData,
} from "../../../../.storybook/decorators";
import { Callout } from "../markdown/callout";
import { Conditional } from "./conditional";
import { If } from "./if";
import type { IfProps } from "./types";

const ORDERS: SqlBlock = { name: "orders", sql: "select * from orders" };
const ALL_ROWS: Row[] = [{ region: "West" }, { region: "North" }];

/** A fake whose row-count queries answer `count` rows. */
function countingDb(count: number): FakeDuckDb {
  return FakeDuckDb.withRowsWhen(ALL_ROWS, (sql) =>
    sql.includes("match_count") ? [{ match_count: count }] : null,
  );
}

const meta = {
  title: "Widgets/If",
  component: If,
  args: {
    data: "orders",
    filters: ["region"],
    condition: "has_rows",
    children: <Callout title="Rows">The search found orders.</Callout>,
  },
} satisfies Meta<IfProps>;

export default meta;
type Story = StoryObj<typeof meta>;

/** `has_rows` renders its children when the count is above zero. */
export const HasRows: Story = {
  render: (args) => (
    <Conditional>
      <If {...args} />
    </Conditional>
  ),
  decorators: [
    withQueryData([ORDERS], countingDb(2)),
    withPageFilters(new FakeFilterUrlPort("?region=West")),
  ],
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Rows")).toBeVisible();
  },
};

/** `no_rows` asks the opposite question of the same count. */
export const NoRows: Story = {
  args: { condition: "no_rows" },
  render: (args) => (
    <Conditional>
      <If {...args} />
    </Conditional>
  ),
  decorators: [
    withQueryData([ORDERS], countingDb(0)),
    withPageFilters(new FakeFilterUrlPort("?region=Atlantis")),
  ],
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Rows")).toBeVisible();
  },
};

/** MDX props bypass the type system: an unknown condition lists the two it accepts. */
export const WrongCondition: Story = {
  args: { condition: "has_data" as never },
  render: (args) => (
    <Conditional>
      <If {...args} />
    </Conditional>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("alert")).toHaveTextContent(
      'condition="has_data" is not one of has_rows, no_rows',
    );
  },
};

/** A branch names no source at all — an author error, reported in place. */
export const NeitherSource: Story = {
  args: { data: undefined },
  render: (args) => (
    <Conditional>
      <If {...args} />
    </Conditional>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("alert")).toHaveTextContent(
      "requires a data prop",
    );
  },
};

/** A branch mounted where no chain can decide it reports the misuse instead
 * of counting rows nobody would see. */
export const OutsideConditional: Story = {
  render: (args) => <If {...args} />,
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("alert")).toHaveTextContent(
      "must be a direct child of <Conditional>",
    );
  },
};
