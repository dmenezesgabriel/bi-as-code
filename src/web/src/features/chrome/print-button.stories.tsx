import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor } from "storybook/test";
import { PrintButton } from "./print-button";
import { PrintModeProvider } from "./print-mode";

// The button reads the print state from the shell's provider; a story that
// holds the readiness wait open shows the face the reader sees while the
// charts finish painting.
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

/** A click disables the control and spins its glyph while it waits, so a
 * second click cannot start a second print. */
export const Preparing: Story = {
  decorators: [
    (Story) => (
      <PrintModeProvider waitForReady={() => new Promise(() => {})}>
        <Story />
      </PrintModeProvider>
    ),
  ],
  play: async ({ canvas }) => {
    const button = canvas.getByRole("button", { name: "Print" });
    button.click();

    await waitFor(() => expect(button).toBeDisabled());
    await expect(button.querySelector("svg")?.getAttribute("class")).toContain(
      "animate-spin",
    );
  },
};
