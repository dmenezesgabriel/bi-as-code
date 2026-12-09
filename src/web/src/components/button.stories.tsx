import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent } from "storybook/test";
import { Button } from "./button";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  LanguagesIcon,
  MoonIcon,
  PanelLeftIcon,
} from "./icons";

const onClick = fn();

const meta: Meta<typeof Button> = {
  title: "Components/Button",
  component: Button,
  args: { onClick },
};

export default meta;

type Story = StoryObj<typeof Button>;

/** The ghost face the header toggles wear: the glyph sets the box, the
 * surface owns the 6 px padding, the 4 px radius and the muted look. */
export const Ghost: Story = {
  render: () => (
    <div className="flex items-center gap-2">
      <Button aria-label="Toggle sidebar" onClick={onClick}>
        <PanelLeftIcon />
      </Button>
      <Button aria-label="Language" title="Language">
        <LanguagesIcon />
      </Button>
      <Button aria-label="Switch to dark mode" title="Switch to dark mode">
        <MoonIcon />
      </Button>
    </div>
  ),
  play: async ({ canvas, canvasElement }) => {
    onClick.mockClear();
    const toggle = canvas.getByRole("button", { name: "Toggle sidebar" });
    await expect(toggle).toBeVisible();

    const style = getComputedStyle(toggle);
    expect(style.paddingTop).toBe("6px");
    expect(style.paddingLeft).toBe("6px");
    expect(style.borderTopLeftRadius).toBe("4px");

    await userEvent.click(toggle);
    expect(onClick).toHaveBeenCalled();
    expect(canvasElement.querySelectorAll("button")).toHaveLength(3);
  },
};

/** The icon face the table's pager draws: a 24 px square whose leading and
 * trailing arrows disable at the first and last page. */
export const Icon: Story = {
  render: () => (
    <div className="flex items-center">
      <Button variant="icon" aria-label="First page" disabled>
        <ChevronLeftIcon />
      </Button>
      <Button variant="icon" aria-label="Next page" onClick={onClick}>
        <ChevronRightIcon />
      </Button>
    </div>
  ),
  play: async ({ canvas }) => {
    onClick.mockClear();
    const first = canvas.getByRole("button", { name: "First page" });
    const next = canvas.getByRole("button", { name: "Next page" });

    const style = getComputedStyle(first);
    expect(style.width).toBe("24px");
    expect(style.height).toBe("24px");
    expect(style.borderTopLeftRadius).toBe("4px");
    await expect(first).toBeDisabled();
    expect(style.opacity).toBe("0.4");

    await userEvent.click(next);
    expect(onClick).toHaveBeenCalled();
  },
};
