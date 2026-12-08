import { describe, expect, it } from "vitest";
import { pagesPlugin } from "./pages-plugin.js";

const plugins = pagesPlugin("/site");

describe("pagesPlugin", () => {
  it("serves the page pipeline as more than one plugin", () => {
    expect(plugins.length).toBeGreaterThan(1);
  });

  it("anchors the pipeline on one plugin named biac:pages", () => {
    // The SPA's empty-project fallback disarms itself by this exact name.
    expect(plugins[0]!.name).toBe("biac:pages");
    expect(
      plugins.filter((plugin) => plugin.name === "biac:pages"),
    ).toHaveLength(1);
  });

  it("gives every plugin its own biac name", () => {
    const names = plugins.map((plugin) => plugin.name);
    expect(new Set(names).size).toBe(names.length);
    expect(names.every((name) => name.startsWith("biac:"))).toBe(true);
  });
});
