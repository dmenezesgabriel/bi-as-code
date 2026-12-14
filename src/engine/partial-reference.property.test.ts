import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { partialFilePath, partialReference } from "./partial-reference.js";

describe("an accepted partial reference", () => {
  it("always names one file inside partials/, whatever it was written as", () => {
    fc.assert(
      fc.property(fc.string(), (written) => {
        const read = partialReference(written);
        if (!read.ok) {
          expect(read.error).toContain(written);
          return;
        }
        const file = partialFilePath(read.reference.name);
        expect(file.startsWith("partials/")).toBe(true);
        expect(`/${file}`).toBe(written);
        expect(file).toMatch(/\.mdx?$/);
        expect(
          file
            .split("/")
            .every(
              (segment) =>
                segment !== "" && segment !== "." && segment !== "..",
            ),
        ).toBe(true);
      }),
    );
  });

  it("never accepts a climb, however the segments are spelled", () => {
    fc.assert(
      fc.property(fc.string(), fc.string(), (a, b) => {
        expect(partialReference(`/partials/${a}/../${b}.md`).ok).toBe(false);
        expect(partialReference(`/partials/../${a}.md`).ok).toBe(false);
      }),
    );
  });

  it("round-trips every path it accepts back to the written form", () => {
    fc.assert(
      fc.property(validName(), (name) => {
        const read = partialReference(`/partials/${name}`);

        expect(read.ok && read.reference.name).toBe(name);
      }),
    );
  });
});

/** A name with no empty, dot or climb segment, ending in a markdown extension. */
function validName(): fc.Arbitrary<string> {
  const segment = fc.stringMatching(/^[a-z0-9][a-z0-9-]*$/);
  return fc
    .array(segment, { minLength: 1, maxLength: 3 })
    .chain((segments) =>
      fc
        .constantFrom("md", "mdx")
        .map((extension) => `${segments.join("/")}.${extension}`),
    );
}
