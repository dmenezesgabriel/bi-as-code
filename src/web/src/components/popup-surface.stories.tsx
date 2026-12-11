import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { Combobox } from "./combobox";
import { Menu } from "./menu";
import { popupSurface } from "./popup-surface";
import { Popover } from "./popover";

const POPOVER_BOX = popupSurface("w-56 overflow-hidden");

const meta: Meta = {
  title: "Components/PopupSurface",
};

export default meta;

type Story = StoryObj<typeof meta>;

/** The box itself: rounded, bordered, on the popover surface, at the body
 * type size and lifted off the page. */
export const StaticSurface: Story = {
  render: () => (
    <div className={POPOVER_BOX}>
      <div className="px-3 py-1.5 text-label">West</div>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const surface = canvasElement.querySelector<HTMLElement>(".w-56");
    if (!surface) throw new Error("popup surface missing");

    const style = getComputedStyle(surface);
    expect(style.borderTopWidth).toBe("1px");
    expect(style.borderTopLeftRadius).toBe("6px");
    expect(style.fontSize).toBe("14px");
    expect(style.boxShadow).not.toBe("none");
    expect(style.backgroundColor).not.toBe("rgba(0, 0, 0, 0)");
  },
};

/** The date range's popup: the surface widened to its presets, clipping the
 * rows against the rounded corners. */
export const PopoverSurface: Story = {
  render: () => (
    <Popover.Root defaultOpen>
      <Popover.Trigger>Ordered</Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner align="start" sideOffset={4} className="z-50">
          <Popover.Popup aria-label="Ordered range" className={POPOVER_BOX}>
            <div className="px-3 py-1.5 text-label">Last 30 Days</div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  ),
  play: async ({ canvasElement }) => {
    const popup = await within(document.body).findByRole("dialog", {
      name: "Ordered range",
    });

    expect(getComputedStyle(popup).borderTopLeftRadius).toBe("6px");
    expect(canvasElement.ownerDocument.body.contains(popup)).toBe(true);
  },
};

/** The language menu: the same surface padded for a radio list, its own
 * outline suppressed while it holds focus. */
export const MenuSurface: Story = {
  render: () => (
    <Menu.Root defaultOpen>
      <Menu.Trigger>Language</Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner align="end" sideOffset={4} className="z-50">
          <Menu.Popup className={popupSurface("min-w-40 py-1 outline-none")}>
            <Menu.RadioGroup value="en">
              <Menu.RadioItem value="en" className="px-3 py-1.5">
                English
              </Menu.RadioItem>
            </Menu.RadioGroup>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  ),
  play: async () => {
    const menu = await within(document.body).findByRole("menu");

    expect(getComputedStyle(menu).paddingTop).toBe("4px");
    expect(getComputedStyle(menu).outlineStyle).toBe("none");
  },
};

/** The select's option list: the surface widened to the trigger's anchor,
 * opened from the trigger the way a reader opens it. */
export const ComboboxSurface: Story = {
  render: () => (
    <Combobox.Root
      items={Combobox.createItems(["North", "South", "West"], {
        getValue: (item: string) => item,
        getLabel: (item: string) => item,
      })}
    >
      <Combobox.Trigger>Region</Combobox.Trigger>
      <Combobox.Portal>
        <Combobox.Positioner align="start" sideOffset={4} className="z-50">
          <Combobox.Popup
            aria-label="Region"
            className={popupSurface("w-[var(--anchor-width)] min-w-40")}
          >
            <Combobox.List>
              {(item: string) => (
                <Combobox.Item key={item} value={item} className="px-3 py-1.5">
                  {item}
                </Combobox.Item>
              )}
            </Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  ),
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("combobox"));

    const page = within(document.body);
    const popup = await page.findByLabelText("Region");
    expect(getComputedStyle(popup).borderTopLeftRadius).toBe("6px");
    expect(page.getByText("West")).toBeVisible();
  },
};

/** The surface arriving from its own anchor: a real menu opened and closed by
 * the play, so both ends of the transition are exercised — a reduced-motion
 * reader gets the same states with no duration to wait for. */
export const AnchoredEntrance: Story = {
  render: () => (
    <Menu.Root>
      <Menu.Trigger>Language</Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner align="end" sideOffset={4} className="z-50">
          <Menu.Popup className={popupSurface("min-w-40 py-1 outline-none")}>
            <Menu.RadioGroup value="en">
              <Menu.RadioItem value="en" className="px-3 py-1.5">
                English
              </Menu.RadioItem>
            </Menu.RadioGroup>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  ),
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Language" }));

    const page = within(document.body);
    const menu = await page.findByRole("menu");
    // The first story render can land before the page's stylesheet has
    // applied the rhythm; the duration is the state under test, so wait for
    // it rather than read a frame too early.
    await waitFor(() =>
      expect(getComputedStyle(menu).transitionDuration).toBe("0.15s"),
    );
    const style = getComputedStyle(menu);
    expect(style.transitionProperty).toContain("opacity");
    expect(style.transitionProperty).toContain("scale");
    expect(style.transformOrigin).not.toBe("50% 50%");

    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(document.body.contains(menu)).toBe(false));
  },
};
