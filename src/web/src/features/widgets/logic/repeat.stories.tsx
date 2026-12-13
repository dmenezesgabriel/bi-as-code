import type { Decorator, Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { FakeDuckDb } from "../../data/fake-duckdb";
import { FakeFilterUrlPort } from "../../filters/fake-url-port";
import {
  withCleanColumnLayouts,
  withPageFilters,
  withQueryData,
} from "../../../../.storybook/decorators";
import { Table } from "../table/table";
import { REGION_WEEK, REGIONS, regionWeekDb } from "./logic.fixture";
import { Repeat } from "./repeat";
import type { RepeatProps } from "./types";

/** One real table per iteration, narrowed by the filter the repeat holds. */
const NARROWED_TABLE = <Table data="region_week" filters={["by_region"]} />;

/** The page a repeat sits on: the fence it reads and a page-filter scope. */
function page(fake: FakeDuckDb, search = ""): Decorator[] {
  return [
    withCleanColumnLayouts,
    withQueryData([REGION_WEEK], fake),
    withPageFilters(new FakeFilterUrlPort(search)),
  ];
}

const meta = {
  title: "Widgets/Repeat",
  component: Repeat,
  args: {
    data: "region_week",
    column: "region",
    id: "by_region",
    filters: "region",
    title: "Region: {value}",
    children: NARROWED_TABLE,
  },
} satisfies Meta<RepeatProps>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One section per distinct region, each table narrowed to its own region. */
export const PerValue: Story = {
  decorators: page(regionWeekDb()),
  play: async ({ canvas }) => {
    for (const region of REGIONS) {
      const section = await canvas.findByRole("region", {
        name: `Region: ${region}`,
      });
      const rows = within(section).getAllByRole("row");
      await expect(rows).toHaveLength(3);
      for (const other of REGIONS.filter((value) => value !== region)) {
        await expect(within(section).queryByText(other)).toBeNull();
      }
    }
  },
};

/** A page filter narrows the repeated set to the one value it holds. */
export const PageFilterNarrowed: Story = {
  decorators: page(regionWeekDb(), "?region=West"),
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("region", { name: "Region: West" }),
    ).toBeVisible();
    await expect(canvas.getAllByRole("region")).toHaveLength(1);
  },
};

/** A fence with no values is no section at all — not an error, not a blank box. */
export const NoValues: Story = {
  decorators: page(FakeDuckDb.withRows([])),
  play: async ({ canvas }) => {
    await expect(canvas.queryAllByRole("region")).toHaveLength(0);
    await expect(canvas.queryByRole("alert")).toBeNull();
  },
};

/** A values query that fails reports the query's own message in place. */
export const ValuesQueryFailed: Story = {
  decorators: page(FakeDuckDb.failing("no such table: region_week")),
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      'could not read "region" values',
    );
  },
};

/** A repeat with nothing inside it is an author error, reported in place. */
export const NoChildren: Story = {
  args: { children: undefined },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("alert")).toHaveTextContent(
      "has no children to repeat",
    );
  },
};

/** A `title` with no `{value}` token still names every iteration, with the
 * same text; each section keeps its own distinct label element. */
export const TitleWithoutValue: Story = {
  args: { title: "By region" },
  decorators: page(regionWeekDb()),
  play: async ({ canvas }) => {
    await expect(
      await canvas.findAllByRole("region", { name: "By region" }),
    ).toHaveLength(REGIONS.length);
  },
};

/** `data` is what names the fence; without it there is nothing to iterate. */
export const MissingData: Story = {
  args: { data: undefined },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("alert")).toHaveTextContent(
      "requires a data prop naming a query",
    );
  },
};

/** `column` is what yields the iterations. */
export const MissingColumn: Story = {
  args: { column: undefined },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("alert")).toHaveTextContent(
      "requires a column prop naming the value column",
    );
  },
};

/** `id` is the filter each iteration holds for its children. */
export const MissingId: Story = {
  args: { id: undefined },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("alert")).toHaveTextContent(
      "requires an id prop naming the filter each iteration holds",
    );
  },
};

/** A `data` no fence or `queries/` file holds — the alert names the missing
 * query, as every data widget does. */
export const UnknownQuery: Story = {
  args: { data: "not_a_query" },
  decorators: page(FakeDuckDb.withRows([])),
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      'no query named "not_a_query"',
    );
  },
};
