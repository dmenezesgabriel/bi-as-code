import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { LoadingCaption, LoadingStatus, Skeleton } from "./skeleton";

const meta: Meta = {
  title: "Components/Skeleton",
};

export default meta;

type Story = StoryObj<typeof meta>;

/** One bar: the sweep is a gradient with motion, and the block is decorative. */
export const Bar: Story = {
  render: () => <Skeleton className="h-4 w-40" />,
  play: async ({ canvasElement }) => {
    const bar = canvasElement.querySelector<HTMLElement>("[data-skeleton]");
    if (!bar) throw new Error("shimmer bar missing");
    const style = getComputedStyle(bar);
    await expect(style.backgroundImage).toContain("linear-gradient");
    await expect(style.animationName).toContain("shimmer");
    await expect(bar).toHaveAttribute("aria-hidden", "true");
  },
};

/** A busy region with the visible status line a sighted reader sees. */
export const BusyRegion: Story = {
  render: () => (
    <LoadingStatus className="w-64">
      <LoadingCaption />
      <Skeleton className="mt-2 h-24 w-full" />
    </LoadingStatus>
  ),
  play: async ({ canvas, canvasElement }) => {
    const status = canvas.getByRole("status", {
      name: "Loading query result",
    });
    await expect(status).toHaveAttribute("aria-busy", "true");
    await expect(canvas.getByText("Loading…")).toBeVisible();
    const block = canvasElement.querySelector<HTMLElement>("[data-skeleton]");
    await expect(block?.getBoundingClientRect().height).toBe(96);
  },
};
