import type { StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";

type PlayContext = Parameters<NonNullable<StoryObj["play"]>>[0];

/** The play of a widget's loading story: its busy region is announced as a status. */
export async function expectLoadingStatus({
  canvas,
}: PlayContext): Promise<void> {
  await expect(
    await canvas.findByRole("status", { name: "Loading query result" }),
  ).toBeVisible();
}

/**
 * The play of a widget's error story: an alert that names the failing query
 * and carries every `fragment` of the engine's message.
 *
 * @example
 * play: expectErrorAlert("weekly_trend", "does not exist")
 */
export function expectErrorAlert(
  queryName: string,
  ...fragments: string[]
): (context: PlayContext) => Promise<void> {
  return async ({ canvas }) => {
    const alert = await canvas.findByRole("alert");
    await expect(alert).toHaveTextContent(queryName);
    for (const fragment of fragments) {
      await expect(alert).toHaveTextContent(fragment);
    }
  };
}

/** The play of a widget's empty story: a query that matched nothing reads "0 rows". */
export async function expectZeroRows({ canvas }: PlayContext): Promise<void> {
  await expect(canvas.getByText("0 rows")).toBeVisible();
}

/**
 * The loading play of a table-backed widget or inline fence: the busy region
 * is announced as a status and no table renders yet.
 */
export async function expectLoadingTableFace(
  context: PlayContext,
): Promise<void> {
  await expectLoadingStatus(context);
  await expect(context.canvas.queryByRole("table")).toBeNull();
}
