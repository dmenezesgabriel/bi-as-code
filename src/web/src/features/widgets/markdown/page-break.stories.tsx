import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { PageBreak } from "./page-break";
import type { PageBreakProps } from "./types";

const meta = {
  title: "Widgets/PageBreak",
  component: PageBreak,
  render: () => (
    <>
      <p>Section above the break</p>
      <PageBreak />
      <p>Section below the break</p>
    </>
  ),
} satisfies Meta<PageBreakProps>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The marker draws nothing on screen; on paper the block after it starts a
 * new sheet — `break-after: page` is the whole behaviour. */
export const Default: Story = {
  play: async ({ canvas }) => {
    const marker = canvas
      .getByText("Section above the break")
      .parentElement?.querySelector("[data-page-break]");
    await expect(marker).toBeInTheDocument();
    const style = getComputedStyle(marker as Element);
    await expect(style.breakAfter).toBe("page");
    await expect(marker).toBeEmptyDOMElement();
  },
};
