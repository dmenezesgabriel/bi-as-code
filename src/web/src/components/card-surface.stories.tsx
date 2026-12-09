import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import {
  Accordion,
  AccordionItem,
} from "../features/widgets/markdown/accordion";
import { Tab, Tabs } from "../features/widgets/markdown/tabs";
import { cardSurface } from "./card-surface";

const meta: Meta = {
  title: "Components/CardSurface",
};

export default meta;

type Story = StoryObj<typeof meta>;

function computed(element: Element): CSSStyleDeclaration {
  return getComputedStyle(element);
}

/** The box every card and well shares: one border, one 8 px radius. */
function expectBox(style: CSSStyleDeclaration): void {
  expect(style.borderTopWidth).toBe("1px");
  expect(style.borderTopLeftRadius).toBe("8px");
}

/** The two faces side by side: the raised card lifts off the page, the well
 * sits inset on the tinted background. */
export const StaticFaces: Story = {
  render: () => (
    <div className="flex gap-4 p-4">
      <div data-testid="card" className={cardSurface("card", "p-4")}>
        Revenue
      </div>
      <div data-testid="well" className={cardSurface("well", "px-4 py-2")}>
        Methodology
      </div>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const card = canvasElement.querySelector<HTMLElement>("[data-testid=card]");
    const well = canvasElement.querySelector<HTMLElement>("[data-testid=well]");
    if (!card || !well) throw new Error("card faces missing");

    expectBox(computed(card));
    expectBox(computed(well));
    expect(computed(card).boxShadow).not.toBe("none");
    expect(computed(well).boxShadow).toBe("none");
    expect(computed(card).backgroundColor).not.toBe(
      computed(well).backgroundColor,
    );
  },
};

/** A reader's two accordion faces: the same box, and only the card lifts. */
export const AccordionHost: Story = {
  render: () => (
    <div className="flex flex-col gap-4 p-4">
      <Accordion variant="well">
        <AccordionItem title="On a well">Shaded panel.</AccordionItem>
      </Accordion>
      <Accordion variant="card">
        <AccordionItem title="On a card">Raised card.</AccordionItem>
      </Accordion>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const [well, card] = canvasElement.querySelectorAll<HTMLElement>(
      "[data-slot=accordion-root]",
    );
    if (!well || !card) throw new Error("accordion roots missing");

    expectBox(computed(well));
    expectBox(computed(card));
    expect(computed(well).boxShadow).toBe("none");
    expect(computed(card).boxShadow).not.toBe("none");
  },
};

/** The well tab tray with its sliding pill: the card face at the tray's
 * inner radius, so the two corners stay concentric. */
export const TabsWellHost: Story = {
  render: () => (
    <div className="p-4">
      <Tabs variant="well">
        <Tab title="Adelie">Adelie penguins live on all three islands.</Tab>
        <Tab title="Gentoo">Gentoo penguins live only on Biscoe.</Tab>
      </Tabs>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const list = canvasElement.querySelector<HTMLElement>("[role=tablist]");
    const pill = list?.querySelector<HTMLElement>("[role=presentation]");
    if (!list || !pill) throw new Error("well tray or pill missing");

    expectBox(computed(list));
    expect(computed(pill).borderTopWidth).toBe("1px");
    expect(computed(pill).borderTopLeftRadius).toBe("6px");
    expect(computed(pill).boxShadow).not.toBe("none");
  },
};
