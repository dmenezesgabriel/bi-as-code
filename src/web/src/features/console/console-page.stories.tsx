import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent } from "storybook/test";
import { withDataRuntime } from "../../../.storybook/decorators";
import { arrowTableOf } from "../data/table.fixture";
import { focusEditor } from "../editor/focus-editor";
import { CannedDuckDb } from "./console-query.fixture";
import { ConsolePage } from "./console-page";

const REGIONS = arrowTableOf([
  { region: "West", n: 140 },
  { region: "North", n: 120 },
  { region: "South", n: 95 },
]);

const STATEMENT =
  "select region, count(*) as orders from orders group by region order by orders desc";

const meta: Meta<typeof ConsolePage> = {
  title: "Console/ConsolePage",
  component: ConsolePage,
  args: { tables: ["orders", "shared", "weekly"] },
  decorators: [withDataRuntime(new CannedDuckDb(REGIONS))],
};

export default meta;

type Story = StoryObj<typeof ConsolePage>;

/** Types `statement` into the console's editor, as a reader does. */
async function typeStatement(
  canvas: Parameters<NonNullable<Story["play"]>>[0]["canvas"],
  statement: string,
): Promise<void> {
  await focusEditor(canvas.getByRole("textbox", { name: "SQL statement" }));
  await userEvent.keyboard(statement);
  // SQL completion opens as the statement is typed; Escape dismisses it, so
  // the story shows the console rather than the keyword popup over it.
  await userEvent.keyboard("{Escape}");
}

/** Nothing has run: Run waits for a statement and the tables are listed. */
export const Empty: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "Run" })).toBeDisabled();
    await expect(canvas.getByText("No statement has run.")).toBeVisible();
    await expect(
      canvas.getByRole("region", { name: "Tables" }),
    ).toHaveTextContent("orders, shared, weekly");
  },
};

/** Run answers with the engine's rows in the app's own table. */
export const Rows: Story = {
  play: async ({ canvas }) => {
    await typeStatement(canvas, STATEMENT);
    await userEvent.click(canvas.getByRole("button", { name: "Run" }));

    await expect(await canvas.findByText("West")).toBeVisible();
    await expect(canvas.getByText("140")).toBeVisible();
    await expect(canvas.getByRole("table")).toBeVisible();
  },
};

/** A write is refused before the engine sees it, and the refusal names it. */
export const RefusedWrite: Story = {
  play: async ({ canvas }) => {
    await typeStatement(canvas, "delete from orders");
    await userEvent.click(canvas.getByRole("button", { name: "Run" }));

    const alert = await canvas.findByRole("alert");
    await expect(alert).toHaveTextContent("Refusing to run SQL");
    await expect(alert).toHaveTextContent("delete from orders");
    await expect(canvas.queryByRole("table")).toBeNull();
  },
};

/** The engine's own failure shows in the result area, naming the table. */
export const EngineError: Story = {
  decorators: [
    withDataRuntime(
      new CannedDuckDb(
        new Error("Catalog Error: Table with name nowhere does not exist"),
      ),
    ),
  ],
  play: async ({ canvas }) => {
    await typeStatement(canvas, "select * from nowhere");
    await userEvent.click(canvas.getByRole("button", { name: "Run" }));

    await expect(await canvas.findByRole("alert")).toHaveTextContent("nowhere");
  },
};
