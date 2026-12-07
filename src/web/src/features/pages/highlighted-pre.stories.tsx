import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent } from "storybook/test";
import { HighlightedPre } from "./highlighted-pre";

const meta: Meta<typeof HighlightedPre> = {
  title: "Pages/HighlightedPre",
  component: HighlightedPre,
};

export default meta;

type Story = StoryObj<typeof HighlightedPre>;

/**
 * One fence ingredient: a token painted from the theme's css variables,
 * which is what `src/engine/highlight-fence.ts` emits into the page module.
 */
function Token({ colour, text }: { colour: string; text: string }) {
  return <span style={{ color: `var(--shiki-token-${colour})` }}>{text}</span>;
}

/** The props the compile step puts on a highlighted fence's `pre`. */
const HIGHLIGHTED = {
  className: "shiki biac-tokens",
  style: {
    backgroundColor: "var(--shiki-background)",
    color: "var(--shiki-foreground)",
  },
} as const;

interface FenceLook {
  pre: HTMLElement;
  muted: string;
  background: string;
  fontSize: string;
  paddingRight: number;
}

/** A highlighted fence's computed look beside the `--muted` token it
 * should be painted with. No waiting: the compile step has already
 * tokenized the fence, so the markup is the first render. */
function fenceLook(canvasElement: HTMLElement): FenceLook {
  const pre = canvasElement.querySelector<HTMLElement>("pre.shiki");
  if (!pre) throw new Error("the fence did not render as a highlighted pre");
  const probe = document.createElement("div");
  probe.style.background = "var(--muted)";
  pre.parentElement!.append(probe);
  const muted = getComputedStyle(probe).backgroundColor;
  probe.remove();
  const style = getComputedStyle(pre);
  return {
    pre,
    muted,
    background: style.backgroundColor,
    fontSize: style.fontSize,
    paddingRight: parseFloat(style.paddingRight),
  };
}

/** A sql fence as the page compile emits it: tokenized into the theme's
 * css variables, on the muted surface in small type, already painted on
 * the first frame. */
export const SqlFence: Story = {
  args: {
    ...HIGHLIGHTED,
    children: (
      <code className="language-sql">
        <span className="line">
          <Token colour="keyword" text="select" />
          {" region, "}
          <Token colour="function" text="count" />
          {"(*) "}
          <Token colour="keyword" text="as" />
          {" orders "}
          <Token colour="keyword" text="from" />
          {" orders"}
        </span>
      </code>
    ),
  },
  play: ({ canvasElement }) => {
    const look = fenceLook(canvasElement);
    expect(look.pre).toHaveTextContent("select region, count(*) as orders");
    expect(look.background).toBe(look.muted);
    expect(look.fontSize).toBe("14px");
    // A token's computed colour resolves through styles.css; an undefined
    // variable would leave the colour empty.
    const token = look.pre.querySelector<HTMLElement>(
      'span[style*="--shiki-token-keyword"]',
    );
    expect(token).not.toBeNull();
    expect(getComputedStyle(token!).color).not.toBe("");
  },
};

/** In dark mode the fence takes the page's dark `--muted`, not shiki's
 * own blue-black theme background. */
export const DarkFence: Story = {
  args: {
    ...HIGHLIGHTED,
    children: (
      <code className="language-sql">
        <span className="line">
          <Token colour="comment" text="-- revenue by region" />
        </span>
        <span className="line">
          <Token colour="keyword" text="select" />
          {" region, "}
          <Token colour="function" text="sum" />
          {"(amount) "}
          <Token colour="keyword" text="from" />
          {" orders"}
        </span>
      </code>
    ),
  },
  globals: { theme: "dark" },
  play: ({ canvasElement }) => {
    const look = fenceLook(canvasElement);
    expect(look.background).toBe(look.muted);
    expect(look.background).not.toBe("rgb(13, 17, 23)");
  },
};

/** A fence wider than its column scrolls inside itself — the page never
 * scrolls sideways — keeps its background and right gutter across the
 * whole scroll, and `Tab` reaches it so a keyboard can scroll it too. */
export const WideFence: Story = {
  args: {
    ...HIGHLIGHTED,
    children: (
      <code className="language-sql">
        <span className="line">
          <Token
            colour="string"
            text="select region, sum(amount) as revenue, count(*) as orders, avg(amount) as average_order from orders group by region order by revenue desc"
          />
        </span>
      </code>
    ),
  },
  decorators: [
    (Story) => (
      <div style={{ width: 240 }}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const { pre, paddingRight } = fenceLook(canvasElement);
    const scroller = pre.parentElement!;
    expect(paddingRight).toBeGreaterThan(0);
    expect(scroller.scrollWidth).toBeGreaterThan(scroller.clientWidth);
    expect(pre.offsetWidth).toBe(scroller.scrollWidth);
    await userEvent.tab();
    await expect(scroller).toHaveFocus();
  },
};

/** An mdx fence — the markup an `mdx echo` snippet shows under its
 * output — arrives tokenized too, so the tag and its attributes read in
 * different colours. */
export const MdxFence: Story = {
  args: {
    ...HIGHLIGHTED,
    children: (
      <code className="language-mdx">
        <span className="line">
          <Token colour="punctuation" text="<" />
          <Token colour="tag" text="BarChart" />{" "}
          <Token colour="constant" text="data" />
          {"="}
          <Token colour="string" text={'"region_share"'} />{" "}
          <Token colour="constant" text="x" />
          {"="}
          <Token colour="string" text={'"region"'} />{" "}
          <Token colour="punctuation" text="/>" />
        </span>
      </code>
    ),
  },
  play: ({ canvasElement }) => {
    const { pre } = fenceLook(canvasElement);
    const tokenColours = new Set(
      [...pre.querySelectorAll<HTMLElement>(".line span")].map(
        (token) => token.style.color,
      ),
    );
    expect(pre).toHaveTextContent('<BarChart data="region_share"');
    expect(tokenColours.size).toBeGreaterThan(1);
  },
};

/** A fence in a language shiki has no grammar for arrives plain: the
 * original `pre` renders, still scrollable and focusable. */
export const NoLanguage: Story = {
  args: {
    children: <code className="language-not-a-real-lang">x = 1</code>,
  },
  play: ({ canvasElement }) => {
    expect(canvasElement.querySelector("pre.shiki")).toBeNull();
    expect(canvasElement.querySelector("pre")).toHaveTextContent("x = 1");
    expect(canvasElement.querySelector("pre")).toHaveAttribute("tabindex", "0");
  },
};
