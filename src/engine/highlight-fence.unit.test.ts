import { describe, expect, it } from "vitest";
import type { Element, Root } from "hast";
import { highlightFenceToHast } from "./highlight-fence.js";

/** Every element under `root`, `root` included. */
function elements(root: Root): Element[] {
  const found: Element[] = [];
  const walk = (node: Root | Element): void => {
    if (node.type === "element") found.push(node);
    for (const child of node.children) {
      if (child.type === "element") walk(child);
    }
  };
  walk(root);
  return found;
}

describe("highlightFenceToHast", () => {
  it("tokenizes a sql fence into a themed pre", async () => {
    const hast = await highlightFenceToHast("sql", "-- note\nselect 1");

    expect(hast?.children[0]).toMatchObject({ tagName: "pre" });
    const pre = hast?.children[0] as Element;
    expect(pre.properties.class).toBe("shiki biac-tokens");
    // The fence background is a token styles.css defines per mode, so the
    // one markup serves light and dark.
    expect(pre.properties.style).toContain("var(--shiki-background)");
    expect(pre.properties.tabindex).toBe("0");
  });

  it("paints tokens from the theme's css variables, not fixed colours", async () => {
    const hast = await highlightFenceToHast("sql", "-- note");
    const tokenStyles = elements(hast as Root)
      .map((element) => element.properties.style)
      .filter((style): style is string => typeof style === "string");

    expect(tokenStyles.some((style) => style.includes("--shiki-token-"))).toBe(
      true,
    );
    expect(tokenStyles.some((style) => /#[0-9a-f]{3,8}\b/i.test(style))).toBe(
      false,
    );
  });

  it("tokenizes a fence's whole text, keeping its line breaks", async () => {
    const hast = await highlightFenceToHast("sql", "select 1\nselect 2");
    const lines = elements(hast as Root).filter(
      (element) => element.properties.class === "line",
    );

    expect(lines).toHaveLength(2);
  });

  it("loads the embedded language an mdx fence needs", async () => {
    const hast = await highlightFenceToHast("mdx", '<BarChart data="q" />');
    const colours = new Set(
      elements(hast as Root)
        .map((element) => element.properties.style)
        .filter((style): style is string => typeof style === "string"),
    );

    // Tag name and attribute value come out as different tokens; a grammar
    // loaded without its embedded languages would leave the attribute plain.
    expect(colours.size).toBeGreaterThan(1);
  });

  it("returns null for a language shiki does not bundle", async () => {
    expect(await highlightFenceToHast("not-a-language", "x = 1")).toBeNull();
  });
});
