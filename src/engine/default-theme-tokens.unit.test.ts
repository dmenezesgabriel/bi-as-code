import { describe, expect, it } from "vitest";
import { ruleBody, tokenIn } from "../../test/lib/stylesheet-tokens.js";
import { contrastRatio } from "./contrast-ratio.js";
import {
  DEFAULT_THEME_TOKENS,
  THEME_TOKEN_NAMES,
} from "./default-theme-tokens.js";

const MODES = [
  ["light", ":root,\n.light,\nhtml[data-print-paper]"],
  ["dark", ".dark"],
] as const;

const checkedNames = [...THEME_TOKEN_NAMES].sort();

/**
 * The brand accent is not a brand colour (`BRAND_TOKENS` cannot replace it),
 * so the engine's contrast table does not carry it; the pairs it paints into
 * are asserted here instead. Every floor is WCAG 2.2 SC 1.4.3 4.5:1 for the
 * text and selection it colours.
 */
const BRAND_ACCENT_FLOORS: readonly (readonly [string, string])[] = [
  ["--brand", "--background"],
  ["--brand", "--card"],
  ["--brand", "--sidebar"],
  ["--brand", "--muted"],
  ["--brand-foreground", "--brand"],
];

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

  it.each(BRAND_ACCENT_FLOORS)(
    "paints %s on %s at 4.5:1 or better",
    (token, other) => {
      expect(
        contrastRatio(tokenIn(body, token), tokenIn(body, other)),
      ).toBeGreaterThanOrEqual(4.5);
    },
  );

  it("paints every chart series colour on the inside label at 3:1 or better", () => {
    // ADR-0016: an on-mark label sits on a series fill at 3:1 (WCAG 2.2 SC
    // 1.4.11). A chart that lets the engine derive a shade between two
    // series colours steps outside this floor, so the chart keeps its own
    // fills — and this floor is what the fills rely on.
    for (const name of THEME_TOKEN_NAMES.filter((token) =>
      /^--chart-[1-9]\d*$/.test(token),
    )) {
      expect(
        contrastRatio(
          tokenIn(body, name),
          tokenIn(body, "--chart-label-inside"),
        ),
        `${name} on --chart-label-inside`,
      ).toBeGreaterThanOrEqual(3);
    }
  });

  it("paints the body foreground on the border tone at 3:1 or better", () => {
    // The tone a grouped treemap's band names itself on: chrome under body
    // text, held to the same non-text floor as a series fill (ADR-0016)
    // plus the 4.5:1 text floor, which the measured pairs clear at ~14:1.
    expect(
      contrastRatio(tokenIn(body, "--foreground"), tokenIn(body, "--border")),
    ).toBeGreaterThanOrEqual(4.5);
  });
});
