import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { withMemoryRouter } from "../../../.storybook/decorators";
import { Callout } from "../widgets/markdown/callout";
import { MarkdownPage } from "./markdown-page";
import { compiledPage } from "./page-module.fixture";

/**
 * The catalog page for `<Partial>`. The include is resolved when the page
 * compiles — the page module carries the fragment's own nodes — so there is
 * no runtime component to mount here: the story shows the page a reader
 * gets, with the fragment's callout in the place the tag stood.
 */
const meta: Meta<typeof MarkdownPage> = {
  title: "Pages/Partials",
  component: MarkdownPage,
  args: { siteTitle: "biac" },
};

export default meta;
type Story = StoryObj<typeof MarkdownPage>;

export const IncludedFragment: Story = {
  args: {
    page: compiledPage({
      title: "Partials",
      default: () => (
        <>
          <h1>Partials</h1>
          <Callout type="info" title="Live examples">
            Every example on these pages runs in the browser, against the sample
            data shipped with the docs project.
          </Callout>
          <p>
            A page includes the fragment with{" "}
            <code>{'<Partial file="/partials/live-examples-note.md" />'}</code>.
          </p>
        </>
      ),
    }),
  },
  decorators: [withMemoryRouter(["/pages/partials"], "/pages/partials")],
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("note")).toHaveTextContent("Live examples");
    await expect(
      canvas.getByText(/sample data shipped with the docs project/),
    ).toBeVisible();
  },
};
