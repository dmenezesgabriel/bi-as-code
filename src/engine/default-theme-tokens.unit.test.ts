import { describe, expect, it } from "vitest";
import { ruleBody, tokenIn } from "../../test/lib/stylesheet-tokens.js";
import {
  DEFAULT_THEME_TOKENS,
  THEME_TOKEN_NAMES,
} from "./default-theme-tokens.js";

const MODES = [
  ["light", ":root,\n.light"],
  ["dark", ".dark"],
] as const;

const checkedNames = [...THEME_TOKEN_NAMES].sort();

describe("the default theme token table", () => {
  it("declares every checked token in both modes, and no other", () => {
    expect(Object.keys(DEFAULT_THEME_TOKENS.light).sort()).toEqual(
      checkedNames,
    );
    expect(Object.keys(DEFAULT_THEME_TOKENS.dark).sort()).toEqual(checkedNames);
  });
});

describe.each(MODES)("the %s default theme tokens", (mode, selector) => {
  const body = ruleBody(selector);

  it("declares every checked token in styles.css", () => {
    for (const name of THEME_TOKEN_NAMES) {
      expect(() => tokenIn(body, name)).not.toThrow();
    }
  });

  it.each(THEME_TOKEN_NAMES)("match %s in styles.css", (name) => {
    expect(DEFAULT_THEME_TOKENS[mode][name]).toBe(tokenIn(body, name));
  });
});
