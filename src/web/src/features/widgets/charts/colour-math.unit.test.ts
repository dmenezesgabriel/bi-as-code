import { describe, expect, it } from "vitest";
import {
  cieLightness,
  contrastRatio,
  darken,
  liftToContrast,
  liftToLightness,
  lighten,
  relativeLuminance,
  sinkToContrast,
  sinkToLightness,
} from "./colour-math";

describe("relativeLuminance", () => {
  it("spans zero at black and one at white", () => {
    expect(relativeLuminance("#000000")).toBe(0);
    expect(relativeLuminance("#ffffff")).toBe(1);
  });

  it("measures the theme's first accent", () => {
    expect(relativeLuminance("#0072b2")).toBeCloseTo(0.1525, 3);
  });

  it("reads the shorthand hex the built stylesheet emits", () => {
    expect(relativeLuminance("#fff")).toBe(1);
    expect(relativeLuminance("#000")).toBe(0);
    expect(relativeLuminance("#07b")).toBeCloseTo(
      relativeLuminance("#0077bb"),
      10,
    );
  });
});

describe("cieLightness", () => {
  it("spans zero at black and one hundred at white", () => {
    expect(cieLightness("#000000")).toBeCloseTo(0, 5);
    expect(cieLightness("#ffffff")).toBe(100);
  });

  it("measures the theme's first accent", () => {
    expect(cieLightness("#0072b2")).toBeCloseTo(46, 0);
  });
});

describe("liftToLightness", () => {
  it("lifts an accent into a pale tint of itself", () => {
    const high = liftToLightness("#0072b2", 91);
    expect(cieLightness(high)).toBeGreaterThanOrEqual(91);
    expect(cieLightness(high) - cieLightness("#0072b2")).toBeGreaterThanOrEqual(
      40,
    );
  });

  it("stops at white", () => {
    expect(liftToLightness("#ffffff", 91)).toBe("#ffffff");
  });
});

describe("contrastRatio", () => {
  it("is symmetric and 21 between black and white", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrastRatio("#ffffff", "#000000")).toBeCloseTo(21, 5);
    expect(contrastRatio("#0072b2", "#1c1917")).toBe(
      contrastRatio("#1c1917", "#0072b2"),
    );
  });

  it("is one for a colour against itself", () => {
    expect(contrastRatio("#1c1917", "#1c1917")).toBeCloseTo(1, 5);
  });

  it("names the offending value when a colour is not hex", () => {
    expect(() => contrastRatio("rebeccapurple", "#ffffff")).toThrow(
      '"rebeccapurple"',
    );
    expect(() => relativeLuminance("#abcd")).toThrow("#abcd");
  });
});

describe("lighten", () => {
  it("raises a colour's lightness and keeps its hue", () => {
    expect(lighten("#0072b2", 0.18)).toBe("#0fa9ff");
    expect(lighten("#0072b2", 0)).toBe("#0072b2");
  });

  it("clamps at white", () => {
    expect(lighten("#f5f5f4", 0.5)).toBe("#ffffff");
  });
});

describe("liftToContrast", () => {
  it("leaves a colour that already clears the floor", () => {
    expect(liftToContrast("#0072b2", "#1c1917", 3)).toBe("#0072b2");
  });

  it("lifts a dark accent until it clears the floor on the dark surface", () => {
    const lifted = liftToContrast("#172554", "#1c1917", 3);
    expect(contrastRatio(lifted, "#1c1917")).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(lifted, "#1c1917")).toBeLessThan(3.2);
  });

  it("stops at white when the surface leaves no room to clear the floor", () => {
    expect(liftToContrast("#ffffff", "#ffffff", 3)).toBe("#ffffff");
  });
});

describe("darken", () => {
  it("lowers a colour's lightness and keeps its hue", () => {
    expect(darken("#0072b2", 0)).toBe("#0072b2");
    expect(relativeLuminance(darken("#0072b2", 0.1))).toBeLessThan(
      relativeLuminance("#0072b2"),
    );
  });

  it("clamps at black", () => {
    expect(darken("#0a0a0a", 0.5)).toBe("#000000");
  });
});

describe("sinkToContrast", () => {
  it("leaves a colour that already clears the floor", () => {
    expect(sinkToContrast("#0072b2", "#ffffff", 3)).toBe("#0072b2");
  });

  it("darkens a pale accent until it clears the floor on a light surface", () => {
    const sunk = sinkToContrast("#f59e0b", "#ffffff", 3);
    expect(contrastRatio(sunk, "#ffffff")).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(sunk, "#ffffff")).toBeLessThan(3.5);
    expect(relativeLuminance(sunk)).toBeLessThan(relativeLuminance("#f59e0b"));
  });

  it("stops at black when the surface leaves no room to clear the floor", () => {
    expect(sinkToContrast("#000000", "#ffffff", 3)).toBe("#000000");
  });
});

describe("sinkToLightness", () => {
  it("darkens an accent to a target L*", () => {
    const dark = sinkToLightness("#0072b2", 30);
    expect(cieLightness(dark)).toBeLessThanOrEqual(30);
    expect(relativeLuminance(dark)).toBeLessThan(relativeLuminance("#0072b2"));
  });

  it("stops at black", () => {
    expect(sinkToLightness("#000000", 30)).toBe("#000000");
  });
});
