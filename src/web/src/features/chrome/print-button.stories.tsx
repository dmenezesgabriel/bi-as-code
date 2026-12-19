import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor } from "storybook/test";
import { PrintButton } from "./print-button";
import { PrintModeProvider } from "./print-mode";

// The button reads the print state from the shell's provider; a story that
// stubs the browser's print dialog drives the same preparation the app runs.
const meta = {
  title: "Chrome/PrintButton",
  component: PrintButton,
  decorators: [
    (Story) => (
      <PrintModeProvider>
        <Story />
      </PrintModeProvider>
    ),
  ],
} satisfies Meta<typeof PrintButton>;

export default meta;
type Story = StoryObj<typeof meta>;

/** At rest the header carries one printer glyph named Print. */
export const Idle: Story = {
  play: async ({ canvas }) => {
    const button = canvas.getByRole("button", { name: "Print" });
    await expect(button).toBeEnabled();
    await expect(button).toHaveAttribute("title", "Print");
  },
};

/** A click prepares the page and disables the control while it waits, so a
 * second click cannot start a second print. */
export const Preparing: Story = {
  play: async ({ canvas }) => {
    const printed = stubPrint();
    try {
      const button = canvas.getByRole("button", { name: "Print" });
      button.click();
      await expect(button).toBeDisabled();
      await waitFor(() => expect(printed.calls()).toBe(1));
      await waitFor(() => expect(button).toBeEnabled());
    } finally {
      printed.restore();
    }
  },
};

/** Replaces the browser's print dialog — the story never opens a real one. */
function stubPrint(): { calls: () => number; restore: () => void } {
  const original = window.print;
  let calls = 0;
  window.print = () => {
    calls += 1;
  };
  return {
    calls: () => calls,
    restore: () => {
      window.print = original;
    },
  };
}
