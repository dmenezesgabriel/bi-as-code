import { describe, expect, it } from "vitest";
import { searchShortcutLabel } from "./shortcut-label";

describe("searchShortcutLabel", () => {
  it.each([
    ["MacIntel", "⌘K"],
    ["macOS", "⌘K"],
    ["iPhone", "⌘K"],
    ["iPad", "⌘K"],
  ])("names the Command chord on %s", (platform, label) => {
    expect(searchShortcutLabel(platform)).toBe(label);
  });

  it.each([
    ["Win32", "Ctrl K"],
    ["Linux x86_64", "Ctrl K"],
    ["Android", "Ctrl K"],
    ["", "Ctrl K"],
  ])("names the Control chord on %s", (platform, label) => {
    expect(searchShortcutLabel(platform)).toBe(label);
  });
});
