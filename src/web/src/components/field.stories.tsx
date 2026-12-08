import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent } from "storybook/test";
import {
  fieldBox,
  FIELD_CONTROL_HEIGHT,
  FIELD_CONTROL_MIN_HEIGHT,
  FIELD_LABEL_ROW,
} from "./field-surface";
import { Input } from "./field";

const meta: Meta = {
  title: "Components/Field",
};

export default meta;

type Story = StoryObj<typeof meta>;

/** The box as a filter trigger wears it: the label row above, one 36 px
 * control below — the two lines a `<FilterBar>` row is scanned by. */
export const TriggerBox: Story = {
  render: () => (
    <div className="w-64">
      <span className={FIELD_LABEL_ROW}>Region</span>
      <div
        aria-hidden="true"
        className={fieldBox(`${FIELD_CONTROL_HEIGHT} flex items-center px-2`)}
      >
        West
      </div>
    </div>
  ),
  play: async ({ canvas, canvasElement }) => {
    const box = canvas.getByText("West");
    const label = canvasElement.querySelector("span");
    if (!label) throw new Error("label missing");

    const labelStyle = getComputedStyle(label);
    expect(labelStyle.fontSize).toBe("14px");
    expect(labelStyle.marginBottom).toBe("4px");

    const boxStyle = getComputedStyle(box);
    expect(boxStyle.height).toBe("36px");
    expect(boxStyle.borderTopWidth).toBe("1px");
    expect(boxStyle.borderTopLeftRadius).toBe("6px");
  },
};

/** The native input the text filters render, already wearing the box. */
export const NativeInput: Story = {
  render: () => (
    <div className="w-64">
      <label htmlFor="story-input" className={FIELD_LABEL_ROW}>
        Search regions
      </label>
      <Input
        id="story-input"
        className={`${FIELD_CONTROL_HEIGHT} w-full px-2 placeholder:text-muted-foreground-faded`}
        placeholder="Search regions"
      />
    </div>
  ),
  play: async ({ canvas }) => {
    const input = canvas.getByLabelText("Search regions");
    await userEvent.type(input, "West");

    await expect(input).toHaveValue("West");
    expect(getComputedStyle(input).borderTopWidth).toBe("1px");
    expect(getComputedStyle(input).height).toBe("36px");
  },
};

/** A site may shorten the box: the date range's popup fields sit at `h-7`,
 * and the override replaces nothing the box still needs. */
export const CompactInput: Story = {
  render: () => (
    <Input aria-label="Start date" className="h-7 w-full px-1.5" type="date" />
  ),
  play: async ({ canvas }) => {
    const input = canvas.getByLabelText("Start date");

    expect(getComputedStyle(input).height).toBe("28px");
    expect(getComputedStyle(input).borderTopWidth).toBe("1px");
    expect(getComputedStyle(input).borderTopLeftRadius).toBe("6px");
  },
};

/** The multi-select's growing box: it takes the minimum control height and
 * lends its inner input the one focus ring `styles.css` draws. */
export const GrowingBoxWithFocusRing: Story = {
  render: () => (
    <>
      <button type="button">before</button>
      <div
        className={fieldBox(
          `${FIELD_CONTROL_MIN_HEIGHT} flex flex-wrap items-center gap-1 px-2 py-1 focus-ring-within`,
        )}
      >
        <span className="rounded-sm bg-accent px-1 text-sm">West</span>
        <input
          aria-label="Search channel"
          className="min-w-0 flex-1 bg-transparent text-sm outline-none"
        />
      </div>
    </>
  ),
  play: async ({ canvas }) => {
    await userEvent.tab();
    await userEvent.tab();

    const input = canvas.getByLabelText("Search channel");
    expect(input).toHaveFocus();

    const box = input.parentElement;
    if (!box) throw new Error("box missing");
    expect(getComputedStyle(box).outlineStyle).toBe("solid");
    expect(getComputedStyle(box).minHeight).toBe("36px");
  },
};
