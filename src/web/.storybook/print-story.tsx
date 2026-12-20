import type { Decorator } from "@storybook/react-vite";
import { PrintModeProvider } from "../src/features/chrome/print-mode";

/**
 * Mounts a story inside the shell's print provider, so the story can be laid
 * out for paper the way the app does it. Every widget with a print state
 * needs it; a story without the provider reads `printing: false` forever.
 *
 * @example
 * export const Print: Story = { decorators: [withPrintMode], ... }
 */
export const withPrintMode: Decorator = (Story) => (
  <PrintModeProvider>
    <Story />
  </PrintModeProvider>
);

/**
 * Lays the mounted story out for paper, as a browser-initiated print does:
 * the provider's `beforeprint` listener commits the state synchronously.
 *
 * @example
 * await printOnPaper();
 * await expect(canvas.getAllByRole("row")).toHaveLength(40);
 */
export function printOnPaper(): void {
  window.dispatchEvent(new Event("beforeprint"));
}
