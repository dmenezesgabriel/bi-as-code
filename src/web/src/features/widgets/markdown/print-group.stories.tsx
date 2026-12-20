import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { PrintGroup } from "./print-group";
import type { PrintGroupProps } from "./types";

const meta: Meta<PrintGroupProps> = {
  title: "Widgets/PrintGroup",
  component: PrintGroup,
  args: {
    children: (
      <>
        <p>Revenue by region</p>
        <p>Sums cover the trading quarter.</p>
      </>
    ),
  },
};

export default meta;
type Story = StoryObj<typeof meta>;

/** The authored shape: the group keeps its content on one sheet and draws
 * nothing itself, so the screen is unchanged. */
export const Default: Story = {
  play: async ({ canvas }) => {
    const group = canvas.getByText("Revenue by region").parentElement!;
    await expect(group.className).toContain("break-inside-avoid");
    await expect(group.className).not.toContain("print:hidden");
    await expect(
      canvas.getByText("Sums cover the trading quarter."),
    ).toBeVisible();
  },
};

/** `hide` keeps the group off paper: the page keeps it on screen, a printed
 * copy leaves it out. */
export const HiddenFromPaper: Story = {
  args: { hide: true },
  play: async ({ canvas }) => {
    const group = canvas.getByText("Revenue by region").parentElement!;
    await expect(group.className).toContain("print:hidden");
    await expect(canvas.getByText("Revenue by region")).toBeVisible();
  },
};
