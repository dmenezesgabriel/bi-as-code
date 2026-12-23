import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { withMemoryRouter } from "../../../.storybook/decorators";
import { Callout } from "../widgets/markdown/callout";
import { MarkdownPage } from "./markdown-page";
import { compiledPage } from "./page-module.fixture";

/**
 * The catalog page for project components. A component's tag is expanded
 * while the page compiles — the page module carries the body with the call
 * site's values filled in — so there is no runtime component to mount here:
 * the story shows the page a reader gets, with the card's own markdown where
 * the tag stood.
 */
const meta: Meta<typeof MarkdownPage> = {
  title: "Pages/Components",
  component: MarkdownPage,
  args: { siteTitle: "biac" },
};

export default meta;
type Story = StoryObj<typeof MarkdownPage>;

export const ExpandedAtCallSite: Story = {
  args: {
    page: compiledPage({
      title: "Components",
      default: () => (
        <>
          <h1>Components</h1>
          <p>
            A page calls{" "}
            <code>{'<KpiCard title="Revenue" data="totals" />'}</code> and gets
            the component&apos;s body with the values filled in.
          </p>
          <h2>Revenue</h2>
          <Callout type="info" title="Expanded while the page compiled">
            The card&apos;s own fence is named KpiCard@1:total for this call
            site, and its title came from the call site.
          </Callout>
        </>
      ),
    }),
  },
  decorators: [withMemoryRouter(["/pages/components"], "/pages/components")],
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("heading", { name: "Revenue" }),
    ).toBeVisible();
    await expect(
      canvas.getByText(/own fence is named KpiCard@1:total/i),
    ).toBeVisible();
  },
};
