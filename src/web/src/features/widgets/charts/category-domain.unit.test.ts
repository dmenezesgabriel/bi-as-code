import { describe, expect, it } from "vitest";
import { domainIndex, emptyCategoryDomain } from "./category-domain";

describe("category domain", () => {
  it("starts with nothing registered", () => {
    expect(emptyCategoryDomain()).toEqual({ index: new Map(), values: [] });
  });

  it("assigns positions in first-appearance order and keeps the raw cells", () => {
    const domain = emptyCategoryDomain();
    expect(domainIndex(domain, "North")).toBe(0);
    expect(domainIndex(domain, "South")).toBe(1);
    expect(domainIndex(domain, "North")).toBe(0);
    expect(domain.values).toEqual(["North", "South"]);
  });

  it("treats a numeric cell and its string form as one category", () => {
    const domain = emptyCategoryDomain();
    const first = domainIndex(domain, 1);
    const again = domainIndex(domain, "1");
    expect(again).toBe(first);
    expect(domain.values).toEqual([1]);
  });

  it("keeps distinct raw cells distinct", () => {
    const domain = emptyCategoryDomain();
    domainIndex(domain, true);
    domainIndex(domain, "true");
    expect(domain.values).toHaveLength(1);
    domainIndex(domain, 2);
    expect(domain.values).toHaveLength(2);
  });
});
